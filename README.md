# Claudes original response

## 1. Project folder

```
~/hub/
  server.py
  data/
    data.json      ← created automatically
```

## 2. `server.py` (standard library only)

This serves everything in `public/` and stores your state in `data/data.json` through two endpoints:

```python
import json, os
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path

ROOT = Path(__file__).parent
PUBLIC = ROOT / "public"
DATA = ROOT / "data" / "data.json"
DATA.parent.mkdir(exist_ok=True)

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC), **kwargs)

    def do_GET(self):
        if self.path == "/api/data":
            self._send(200, DATA.read_bytes() if DATA.exists() else b"{}")
        else:
            super().do_GET()

    def do_POST(self):
        if self.path != "/api/data":
            return self._send(404, b'{"error":"not found"}')
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        try:
            json.loads(body)
        except ValueError:
            return self._send(400, b'{"error":"invalid json"}')
        tmp = DATA.with_suffix(".tmp")
        tmp.write_bytes(body)
        os.replace(tmp, DATA)          # atomic: no half-written files
        self._send(200, b'{"ok":true}')

    def _send(self, code, body):
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

ThreadingHTTPServer(("127.0.0.1", 8000), Handler).serve_forever()
```

It binds to `127.0.0.1`, so nothing on your Wi-Fi network can reach it directly. Only Tailscale (next steps) exposes it, and only to your devices.

In your page, loading and saving are then just:

```js
async function load() {
  return (await fetch("/api/data")).json();
}

async function save(data) {
  await fetch("/api/data", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}
```

## 3. NixOS configuration

```nix
services.tailscale.enable = true;

systemd.user.services.my-hub = {
  description = "Personal hub web server";
  wantedBy = [ "default.target" ];
  serviceConfig = {
    ExecStart = "${pkgs.python3}/bin/python3 %h/my-hub/server.py";
    WorkingDirectory = "%h/my-hub";
    Restart = "on-failure";
  };
};
```

`%h` expands to your home directory. Run `sudo nixos-rebuild switch`, then `systemctl --user start my-hub` the first time; after that, it starts automatically when you log in. Check it with `systemctl --user status my-hub`, and after editing `server.py` restart it with `systemctl --user restart my-hub`. Changes to the HTML, CSS and JS files only need a browser refresh.

## 4. Tailscale

1. Run `sudo tailscale up` and sign in.
2. In the Tailscale admin console, under DNS, turn on **MagicDNS** and **HTTPS certificates**.
3. Run `sudo tailscale serve --bg 8000`. This setting survives reboots.

Your site is now at `https://<laptop-name>.<your-tailnet>.ts.net` with a valid certificate. Use **`serve`**, not `funnel`: funnel would make the site public on the internet.

## 5. Your phone

Install the Tailscale app, sign in with the same account, and open the `ts.net` address. "Add to Home Screen" makes it feel like an app. On the laptop itself, you can use either the `ts.net` address or `http://localhost:8000`. Both show the same data, since it lives on the server rather than in the browser.

## Laptop-specific notes

- **Who can access it:** any device signed in to your tailnet, and nothing else. Keep your tailnet just for your own devices, and remove old ones in the admin console. If you ever add someone else's device, Tailscale's access rules let you limit what each device can reach.
- **When the laptop sleeps,** your phone just can't connect. Have your `load()` and `save()` catch failed requests and show a small "hub offline" message, so you don't think you saved something you didn't.
- **Simultaneous edits:** if you edit on both devices at the same moment, the last save wins. That's fine for one person.
- **Backups:** everything is in `~/my-hub/data/data.json`. If `~/my-hub` is a git repo, add `data/` to `.gitignore` and back it up separately, or commit it deliberately if you want history.
