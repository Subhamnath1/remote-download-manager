"""Integration and unit tests for 24/7 Termux persistence scripts, SIGHUP immunity, and subprocess cleanup."""

from __future__ import annotations

import os
import shutil
import signal
import socket
import stat
import subprocess
import sys
import threading
import time
from pathlib import Path

from config.settings import Settings
from core.device_tools import DeviceTools


REPO_ROOT = Path(__file__).resolve().parent.parent


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _write_exe(path: Path, content: str) -> None:
    path.write_text(content, encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)


def _setup_sandbox(tmp_path: Path, *, write_main_stub: bool = True) -> tuple[Path, Path, Path, int]:
    """Create an isolated runnable copy of scripts/ + config/ + stub binaries."""
    proj = tmp_path / "proj"
    home = tmp_path / "home"
    bin_dir = tmp_path / "bin"
    proj.mkdir(parents=True)
    home.mkdir(parents=True)
    bin_dir.mkdir(parents=True)

    shutil.copytree(REPO_ROOT / "scripts", proj / "scripts")
    shutil.copytree(REPO_ROOT / "config", proj / "config")
    for script in (proj / "scripts").glob("*.sh"):
        txt = script.read_text(encoding="utf-8").replace(
            "#!/data/data/com.termux/files/usr/bin/bash",
            "#!/usr/bin/env bash",
        )
        script.write_text(txt, encoding="utf-8")
        script.chmod(script.stat().st_mode | stat.S_IXUSR)

    port = _free_port()
    (proj / ".env").write_text(
        "\n".join(
            [
                "CLOUDFLARE_HUB_WS_URL=wss://hub.example.workers.dev/ws/device",
                "DEVICE_AUTH_TOKEN=devsecret123",
                "DEVICE_ID=test-phone",
                'DEVICE_NAME="Test Phone"',
                f"ARIA2_RPC_PORT={port}",
                "ARIA2_RPC_SECRET=testsecret",
                f"DOWNLOAD_DIR={tmp_path / 'downloads'}",
            ]
        )
        + "\n",
        encoding="utf-8",
    )

    if write_main_stub:
        (proj / "main.py").write_text(
            "import signal, sys, time\n"
            "if hasattr(signal, 'SIGHUP'):\n"
            "    signal.signal(signal.SIGHUP, signal.SIG_IGN)\n"
            "stop = False\n"
            "def _stop(*_):\n"
            "    global stop\n"
            "    stop = True\n"
            "signal.signal(signal.SIGTERM, _stop)\n"
            "signal.signal(signal.SIGINT, _stop)\n"
            "while not stop:\n"
            "    time.sleep(0.1)\n",
            encoding="utf-8",
        )

    # Stub aria2c daemon that binds ARIA2_RPC_PORT and stays running as a daemon
    _write_exe(
        bin_dir / "aria2c",
        f"""#!{sys.executable}
import os, signal, socket, sys, time
conf = ""
for arg in sys.argv[1:]:
    if arg.startswith("--conf-path="):
        conf = arg.split("=", 1)[1]
port = {port}
if "--daemon=true" in sys.argv:
    pid = os.fork()
    if pid > 0:
        sys.exit(0)
    os.setsid()
stop = False
def _stop(*_):
    global stop
    stop = True
signal.signal(signal.SIGTERM, _stop)
srv = socket.socket()
srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
srv.bind(("127.0.0.1", port))
srv.listen(5)
while not stop:
    time.sleep(0.1)
srv.close()
""",
    )

    state_log = tmp_path / "stub_calls.log"
    _write_exe(
        bin_dir / "termux-wake-lock",
        f"#!/usr/bin/env bash\necho wake-lock >> '{state_log}'\n",
    )
    _write_exe(
        bin_dir / "termux-wake-unlock",
        f"#!/usr/bin/env bash\necho wake-unlock >> '{state_log}'\n",
    )
    _write_exe(
        bin_dir / "termux-reload-settings",
        f"#!/usr/bin/env bash\necho reload-settings >> '{state_log}'\n",
    )
    _write_exe(
        bin_dir / "termux-job-scheduler",
        f"#!/usr/bin/env bash\necho \"job-scheduler $*\" >> '{state_log}'\n",
    )
    _write_exe(
        bin_dir / "crond",
        f"#!/usr/bin/env bash\necho crond >> '{state_log}'\n",
    )

    cron_file = tmp_path / "crontab.txt"
    _write_exe(
        bin_dir / "crontab",
        f"""#!/usr/bin/env bash
if [ "${{1:-}}" = "-l" ]; then
    [ -f '{cron_file}' ] && cat '{cron_file}'
    exit 0
fi
if [ "${{1:-}}" = "-" ]; then
    cat > '{cron_file}'
    exit 0
fi
""",
    )

    _write_exe(
        bin_dir / "adb",
        f"""#!/usr/bin/env bash
if [ "${{1:-}}" = "get-state" ]; then
    echo "device"
    exit 0
fi
echo "adb $*" >> '{state_log}'
""",
    )

    return proj, home, bin_dir, port


def _sandbox_env(home: Path, bin_dir: Path) -> dict[str, str]:
    env = os.environ.copy()
    env["HOME"] = str(home)
    env["PREFIX"] = "/nonexistent-prefix"
    env["PATH"] = f"{bin_dir}:{env.get('PATH', '')}"
    return env


def _wait_for_pidfile(pid_file: Path, timeout: float = 8.0) -> int:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if pid_file.exists():
            raw = pid_file.read_text(encoding="utf-8").strip()
            if raw.isdigit():
                pid = int(raw)
                try:
                    os.kill(pid, 0)
                    return pid
                except OSError:
                    pass
        time.sleep(0.1)
    raise AssertionError(f"Timed out waiting for active PID in {pid_file}")


def test_shell_scripts_syntax() -> None:
    for script in sorted((REPO_ROOT / "scripts").glob("*.sh")):
        res = subprocess.run(["bash", "-n", str(script)], capture_output=True, text=True)
        assert res.returncode == 0, f"{script.name} syntax error: {res.stderr}"


def test_ensure_running_idempotent_sighup_and_stop(tmp_path: Path) -> None:
    proj, home, bin_dir, _ = _setup_sandbox(tmp_path)
    env = _sandbox_env(home, bin_dir)

    try:
        res = subprocess.run(
            [str(proj / "scripts" / "ensure_running.sh")],
            env=env,
            capture_output=True,
            text=True,
            timeout=15,
        )
        assert res.returncode == 0, res.stderr

        sup_pid = _wait_for_pidfile(proj / "data/pids/supervisor.pid")
        bot_pid = _wait_for_pidfile(proj / "data/pids/bot.pid")
        aria_pid = _wait_for_pidfile(proj / "data/pids/aria2.pid")

        # Second invocation must be idempotent (same PIDs)
        res2 = subprocess.run(
            [str(proj / "scripts" / "ensure_running.sh")],
            env=env,
            capture_output=True,
            text=True,
            timeout=10,
        )
        assert res2.returncode == 0
        assert int((proj / "data/pids/supervisor.pid").read_text().strip()) == sup_pid
        assert int((proj / "data/pids/bot.pid").read_text().strip()) == bot_pid
        assert int((proj / "data/pids/aria2.pid").read_text().strip()) == aria_pid

        # SIGHUP must NOT kill supervisor or main.py
        os.kill(sup_pid, signal.SIGHUP)
        os.kill(bot_pid, signal.SIGHUP)
        time.sleep(0.5)
        os.kill(sup_pid, 0)
        os.kill(bot_pid, 0)
    finally:
        subprocess.run([str(proj / "scripts" / "stop_all.sh")], env=env, timeout=15)

    assert not (proj / "data/pids/supervisor.pid").exists()
    assert not (proj / "data/pids/bot.pid").exists()
    assert not (proj / "data/pids/aria2.pid").exists()
    calls = (tmp_path / "stub_calls.log").read_text(encoding="utf-8")
    assert "wake-lock" in calls
    assert "wake-unlock" in calls


def test_stale_recycled_pid_recovery(tmp_path: Path) -> None:
    proj, home, bin_dir, _ = _setup_sandbox(tmp_path)
    env = _sandbox_env(home, bin_dir)

    # Simulate OS PID reuse: supervisor.pid & bot.pid point to an unrelated live `sleep` process
    decoy = subprocess.Popen(["sleep", "30"])
    try:
        pid_dir = proj / "data/pids"
        pid_dir.mkdir(parents=True, exist_ok=True)
        (pid_dir / "supervisor.pid").write_text(str(decoy.pid), encoding="utf-8")
        (pid_dir / "bot.pid").write_text(str(decoy.pid), encoding="utf-8")

        res = subprocess.run(
            [str(proj / "scripts" / "ensure_running.sh")],
            env=env,
            capture_output=True,
            text=True,
            timeout=15,
        )
        assert res.returncode == 0, res.stderr

        sup_pid = _wait_for_pidfile(pid_dir / "supervisor.pid")
        bot_pid = _wait_for_pidfile(pid_dir / "bot.pid")
        assert sup_pid != decoy.pid
        assert bot_pid != decoy.pid
    finally:
        decoy.terminate()
        decoy.wait(timeout=5)
        subprocess.run([str(proj / "scripts" / "stop_all.sh")], env=env, timeout=15)


def test_adopts_orphan_aria2_and_keeps_wakelock_on_unexpected_kill(tmp_path: Path) -> None:
    proj, home, bin_dir, _ = _setup_sandbox(tmp_path)
    env = _sandbox_env(home, bin_dir)
    runtime_conf = proj / "config/aria2.runtime.conf"
    runtime_conf.write_text("# pre-existing\n", encoding="utf-8")

    # Pre-launch aria2c without aria2.pid
    pre_aria = subprocess.run([str(bin_dir / "aria2c"), f"--conf-path={runtime_conf}", "--daemon=true"], env=env)
    assert pre_aria.returncode == 0
    time.sleep(0.3)

    try:
        res = subprocess.run(
            [str(proj / "scripts" / "ensure_running.sh")],
            env=env,
            capture_output=True,
            text=True,
            timeout=15,
        )
        assert res.returncode == 0, res.stderr
        sup_pid = _wait_for_pidfile(proj / "data/pids/supervisor.pid")
        _wait_for_pidfile(proj / "data/pids/bot.pid")
        _wait_for_pidfile(proj / "data/pids/aria2.pid")

        # Unexpected SIGTERM on supervisor should NOT call termux-wake-unlock
        os.kill(sup_pid, signal.SIGTERM)
        time.sleep(0.6)
        calls = (tmp_path / "stub_calls.log").read_text(encoding="utf-8")
        assert "wake-unlock" not in calls
    finally:
        subprocess.run([str(proj / "scripts" / "stop_all.sh")], env=env, timeout=15)


def test_delayed_download_dir_mount_does_not_crash_on_boot(tmp_path: Path) -> None:
    proj, home, bin_dir, _ = _setup_sandbox(tmp_path)
    env = _sandbox_env(home, bin_dir)

    parent_mnt = tmp_path / "emulated"
    parent_mnt.mkdir()
    parent_mnt.chmod(0o555)  # Read-only initially, like unmounted /sdcard at boot
    env_file = proj / ".env"
    env_file.write_text(
        env_file.read_text(encoding="utf-8").replace(
            f"DOWNLOAD_DIR={tmp_path / 'downloads'}",
            f"DOWNLOAD_DIR={parent_mnt / 'Download'}",
        ),
        encoding="utf-8",
    )

    def _unlock_later() -> None:
        time.sleep(1.5)
        parent_mnt.chmod(0o755)

    t = threading.Thread(target=_unlock_later, daemon=True)
    t.start()
    try:
        res = subprocess.run(
            [str(proj / "scripts" / "ensure_running.sh")],
            env=env,
            capture_output=True,
            text=True,
            timeout=15,
        )
        assert res.returncode == 0, res.stderr
        _wait_for_pidfile(proj / "data/pids/supervisor.pid")
        _wait_for_pidfile(proj / "data/pids/bot.pid", timeout=10.0)
        assert (parent_mnt / "Download").is_dir()
    finally:
        parent_mnt.chmod(0o755)
        subprocess.run([str(proj / "scripts" / "stop_all.sh")], env=env, timeout=15)


def test_install_24x7_idempotent_and_configures_all_layers(tmp_path: Path) -> None:
    proj, home, bin_dir, _ = _setup_sandbox(tmp_path)
    env = _sandbox_env(home, bin_dir)

    termux_dir = home / ".termux"
    termux_dir.mkdir(parents=True)
    (termux_dir / "termux.properties").write_text(
        "# extra-keys = []\n# allow-external-apps = true\n",
        encoding="utf-8",
    )
    (tmp_path / "crontab.txt").write_text("0 * * * * echo keep_me\n", encoding="utf-8")

    try:
        res = subprocess.run(
            [str(proj / "scripts" / "install_24x7.sh")],
            env=env,
            capture_output=True,
            text=True,
            timeout=20,
        )
        assert res.returncode == 0, res.stderr + res.stdout

        # Re-run to verify idempotency
        res2 = subprocess.run(
            [str(proj / "scripts" / "install_24x7.sh")],
            env=env,
            capture_output=True,
            text=True,
            timeout=20,
        )
        assert res2.returncode == 0, res2.stderr + res2.stdout

        props = (termux_dir / "termux.properties").read_text(encoding="utf-8")
        assert "allow-external-apps = true" in props
        assert props.count("allow-external-apps") == 1

        boot_script = termux_dir / "boot/start-remote-dl.sh"
        assert boot_script.exists()
        assert str(proj) in boot_script.read_text(encoding="utf-8")

        bashrc = (home / ".bashrc").read_text(encoding="utf-8")
        assert bashrc.count("ensure_running.sh") == 1

        cron_txt = (tmp_path / "crontab.txt").read_text(encoding="utf-8")
        assert "echo keep_me" in cron_txt
        assert cron_txt.count("ensure_running.sh") == 1

        calls = (tmp_path / "stub_calls.log").read_text(encoding="utf-8")
        assert "job-scheduler" in calls
        assert "--job-id 7701" in calls
        assert "reload-settings" in calls
        assert "SYSTEM_ALERT_WINDOW allow" in calls
        assert "max_phantom_processes" in calls
    finally:
        subprocess.run([str(proj / "scripts" / "stop_all.sh")], env=env, timeout=15)


def test_main_ignores_sighup(monkeypatch) -> None:
    import main as app_main
    from config.settings import ConfigError

    monkeypatch.setattr(app_main, "load_settings", lambda: (_ for _ in ()).throw(ConfigError("no env")))
    prev = signal.getsignal(signal.SIGHUP)
    try:
        rc = app_main.main()
        assert rc == 2
        assert signal.getsignal(signal.SIGHUP) == signal.SIG_IGN
    finally:
        signal.signal(signal.SIGHUP, prev)


async def test_device_tools_run_proc_kills_hung_subprocess(tmp_path: Path) -> None:
    settings = Settings(
        telegram_bot_token="123:ABC",
        authorized_user_id=1,
        aria2_rpc_url="http://127.0.0.1:6800/jsonrpc",
        aria2_rpc_port=6800,
        aria2_rpc_secret="secret",
        download_dir=tmp_path,
        session_file=tmp_path / "aria2.session",
        state_db_path=tmp_path / "state.db",
        log_dir=tmp_path / "logs",
        poll_interval_active=3.0,
        poll_interval_idle=15.0,
        stall_timeout_seconds=120,
        telegram_edit_min_interval=3.0,
        max_concurrent_downloads=3,
        log_level="INFO",
    )
    tools = DeviceTools(settings)
    rc, out, err = await tools._run_proc(sys.executable, "-c", "import time; time.sleep(30)", timeout=0.2)
    assert rc == 124
    assert out == ""
    assert "Timed out" in err
