# Future Web / Mini-App Expansion

The `core/` and `state/` packages have zero Telegram dependencies. To add a browser-based dashboard later:

1. **AriaNg over Private Tunnel**:
   - Point AriaNg to `127.0.0.1:6800/jsonrpc` exposed strictly through an authenticated Tailscale or Cloudflare Zero Trust tunnel.
   - Keep `rpc-listen-all=false` and `rpc-secret` enabled.
2. **Telegram Mini App / FastAPI Backend**:
   - Instantiate `Aria2RPCClient` + `DownloadService` inside a FastAPI app in this directory.
   - Stream `DownloadService.list_tasks()` over WebSockets and validate Telegram `initData` against `AUTHORIZED_USER_ID`.
