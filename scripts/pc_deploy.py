"""One-command PC -> Termux updater over a single SSH/SFTP connection."""

from __future__ import annotations

import argparse
import os
import posixpath
import sys
from pathlib import Path

from dotenv import load_dotenv
import paramiko


PROJECT_ROOT = Path(__file__).resolve().parent.parent
EXCLUDE_DIRS = {".venv", "__pycache__", ".pytest_cache", "data", "logs", "downloads", ".git", "tests"}
EXCLUDE_FILES = {".deploy.env", ".deploy.env.example", "update_phone.ps1"}
EXCLUDE_EXTS = {".pyc", ".pyo"}
LF_FILES = {".env", ".env.example", "aria2.conf.template"}


def should_normalize_lf(filename: str) -> bool:
    """Return True if CRLF line endings should be normalized to LF on upload."""
    return filename.endswith(".sh") or filename in LF_FILES


def load_deploy_config(deploy_env: Path | None = None) -> dict[str, str]:
    """Load SSH target details from `.deploy.env` and process environment."""
    target = deploy_env or (PROJECT_ROOT / ".deploy.env")
    if target.exists():
        load_dotenv(dotenv_path=target, override=False)

    return {
        "host": os.getenv("TERMUX_HOST", "").strip(),
        "port": os.getenv("TERMUX_PORT", "8022").strip(),
        "user": os.getenv("TERMUX_USER", "").strip(),
        "password": os.getenv("TERMUX_PASS", "").strip(),
        "remote_dir": os.getenv(
            "TERMUX_REMOTE_DIR",
            "/data/data/com.termux/files/home/remote-download-manager",
        ).strip(),
    }


def _sftp_mkdir_p(sftp: paramiko.SFTPClient, remote_dir: str) -> None:
    parts: list[str] = []
    cur = remote_dir
    while cur and cur not in ("/", "."):
        parts.append(cur)
        cur = posixpath.dirname(cur)
    for directory in reversed(parts):
        try:
            sftp.stat(directory)
        except OSError:
            sftp.mkdir(directory)


def _remote_exists(sftp: paramiko.SFTPClient, remote_path: str) -> bool:
    try:
        sftp.stat(remote_path)
        return True
    except OSError:
        return False


def upload_code(
    sftp: paramiko.SFTPClient,
    local_root: Path,
    remote_root: str,
    *,
    upload_env: bool = False,
) -> int:
    """Upload updated project files over SFTP, preserving remote data/logs/.env."""
    _sftp_mkdir_p(sftp, remote_root)
    remote_env_path = posixpath.join(remote_root, ".env")
    should_push_env = upload_env or not _remote_exists(sftp, remote_env_path)

    count = 0
    for root, dirs, files in os.walk(local_root):
        dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS]
        rel_dir = Path(root).relative_to(local_root)
        remote_dir = (
            remote_root
            if str(rel_dir) == "."
            else posixpath.join(remote_root, *rel_dir.parts)
        )
        _sftp_mkdir_p(sftp, remote_dir)

        for fname in files:
            if fname in EXCLUDE_FILES or Path(fname).suffix in EXCLUDE_EXTS:
                continue
            if fname == ".env" and not should_push_env:
                continue

            local_file = Path(root) / fname
            remote_file = posixpath.join(remote_dir, fname)
            if should_normalize_lf(fname):
                raw = local_file.read_bytes().replace(b"\r\n", b"\n")
                with sftp.open(remote_file, "wb") as rf:
                    rf.write(raw)
            else:
                sftp.put(str(local_file), remote_file)
            count += 1
    return count


def run_remote_stream(client: paramiko.SSHClient, cmd: str, timeout: int = 300) -> int:
    """Execute a remote shell command and stream stdout/stderr live."""
    _, stdout, stderr = client.exec_command(cmd, timeout=timeout)
    while not stdout.channel.exit_status_ready():
        while stdout.channel.recv_ready():
            sys.stdout.write(stdout.channel.recv(4096).decode("utf-8", errors="replace"))
            sys.stdout.flush()
        while stdout.channel.recv_stderr_ready():
            sys.stderr.write(stdout.channel.recv_stderr(4096).decode("utf-8", errors="replace"))
            sys.stderr.flush()

    for remaining in stdout.read().decode("utf-8", errors="replace"):
        sys.stdout.write(remaining)
    for remaining_err in stderr.read().decode("utf-8", errors="replace"):
        sys.stderr.write(remaining_err)
    sys.stdout.flush()
    sys.stderr.flush()
    return stdout.channel.recv_exit_status()


def build_remote_command(remote_dir: str, *, force_setup: bool, no_restart: bool) -> str:
    """Build the single-session remote Termux setup/update command."""
    restart_flag = "--no-restart" if no_restart else ""
    setup_block = (
        f"if {'true' if force_setup else '! command -v aria2c >/dev/null 2>&1'}; then "
        "echo '[Termux] Installing aria2 and termux-api...'; "
        "pkg update -y && DEBIAN_FRONTEND=noninteractive pkg install -y "
        "-o Dpkg::Options::='--force-confdef' -o Dpkg::Options::='--force-confold' aria2 termux-api; "
        "fi; "
    )
    return (
        f"command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock || true; "
        f"{setup_block}"
        f"cd '{remote_dir}' && chmod +x scripts/*.sh && "
        f"bash scripts/update.sh --no-git {restart_flag}; "
        f"echo '--- Recent bot.log ---'; "
        f"tail -n 10 '{remote_dir}/logs/bot.log' 2>/dev/null || true"
    )


def main() -> int:
    """Connect once to Termux, push local changes, and run remote update/restart."""
    cfg = load_deploy_config()
    parser = argparse.ArgumentParser(description="Push updates from PC to Termux over SSH.")
    parser.add_argument("--host", default=cfg["host"], help="Termux device IP/host")
    parser.add_argument("--port", type=int, default=int(cfg["port"] or 8022), help="SSH port")
    parser.add_argument("--user", default=cfg["user"], help="Termux SSH username")
    parser.add_argument("--password", default=cfg["password"], help="Termux SSH password")
    parser.add_argument("--remote-dir", default=cfg["remote_dir"], help="Target directory on Termux")
    parser.add_argument("--upload-env", action="store_true", help="Overwrite remote .env with local .env")
    parser.add_argument("--setup", action="store_true", help="Force Termux pkg install (aria2, termux-api)")
    parser.add_argument("--no-restart", action="store_true", help="Upload and upgrade without restarting daemon")
    args = parser.parse_args()

    if not args.host or not args.user or not args.password:
        print("ERROR: Missing host/user/password. Set them in .deploy.env or pass CLI flags.", file=sys.stderr)
        return 2

    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    print(f"[PC->Termux] Connecting to {args.user}@{args.host}:{args.port}...")
    try:
        client.connect(
            hostname=args.host,
            port=args.port,
            username=args.user,
            password=args.password,
            timeout=15,
            look_for_keys=False,
            allow_agent=False,
        )
    except Exception as exc:
        print(
            f"ERROR: Could not connect to {args.host}:{args.port}: {exc}\n"
            "Make sure Termux sshd is running on your phone and both devices are on the same network.",
            file=sys.stderr,
        )
        return 1

    transport = client.get_transport()
    if transport is not None:
        transport.set_keepalive(15)

    try:
        sftp = client.open_sftp()
        try:
            uploaded = upload_code(
                sftp,
                PROJECT_ROOT,
                args.remote_dir,
                upload_env=args.upload_env,
            )
            print(f"[PC->Termux] Uploaded {uploaded} files to {args.remote_dir}")
        finally:
            sftp.close()

        remote_cmd = build_remote_command(
            args.remote_dir,
            force_setup=args.setup,
            no_restart=args.no_restart,
        )
        return run_remote_stream(client, remote_cmd, timeout=300)
    finally:
        client.close()


if __name__ == "__main__":
    raise SystemExit(main())
