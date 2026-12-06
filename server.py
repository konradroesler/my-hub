import json
import mimetypes
import os
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit, unquote

HERE = Path(__file__).resolve().parent
SITE = Path(os.environ.get("HUB_SITE", HERE / "site")).expanduser()
DATA = Path(os.environ.get("HUB_DATA", HERE / "data")).expanduser() / "data.json"
ATTACHMENTS = DATA.parent / "attachments"
ATTACHMENTS.mkdir(parents=True, exist_ok=True)
PORT = int(os.environ.get("HUB_PORT", 8000))
LOCAL_HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}
MAX_BODY = 100 * 1024 * 1024

def allowed_host(host):
    # Local names, or our tailnet name via `tailscale serve` (port 443, so no port in Host).
    # Anything else is DNS rebinding: a foreign domain pointed at 127.0.0.1.
    return host in LOCAL_HOSTS or (host.endswith(".ts.net") and ":" not in host)

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(SITE), **kwargs)

    def parse_request(self):
        if not super().parse_request():
            return False
        host = (self.headers.get("Host") or "").lower()
        if not allowed_host(host):
            self.send_error(403, "unknown host")
            return False
        # Browsers send Origin on cross-site writes: only accept writes from the hub's own pages
        origin = self.headers.get("Origin")
        if self.command not in ("GET", "HEAD") and origin is not None and urlsplit(origin).netloc.lower() != host:
            self.send_error(403, "cross-origin request")
            return False
        return True

    def send_head(self):
        # Never serve hidden paths like /.git or /.env from the repo
        path = unquote(urlsplit(self.path).path)
        if any(part.startswith(".") for part in path.split("/")):
            self.send_error(404)
            return None
        return super().send_head()

    def end_headers(self):
        # Browsers must revalidate (cheap 304s), so applet edits show up on every device
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/data":
            return self._send(200, DATA.read_bytes() if DATA.exists() else b"{}")
        if path == "/api/attachments":
            names = sorted(f.name for f in ATTACHMENTS.iterdir() if f.is_file() and not f.name.startswith("."))
            return self._send(200, json.dumps(names).encode())
        if path.startswith("/api/attachments/"):
            file = self._attachment(path)
            if not file or not file.is_file():
                return self._send(404, b'{"error":"not found"}')
            # Sandboxed: an uploaded .html or .svg opened directly can't run scripts as the hub
            return self._send(200, file.read_bytes(), mimetypes.guess_type(file.name)[0] or "application/octet-stream",
                              {"Content-Security-Policy": "sandbox"})
        super().do_GET()

    def do_POST(self):
        path = urlsplit(self.path).path
        if path.startswith("/api/attachments/"):
            file = self._attachment(path)
            if not file:
                return self._send(400, b'{"error":"invalid name"}')
            body = self._body()
            if body is None:
                return
            tmp = file.with_name("." + file.name + ".tmp")
            tmp.write_bytes(body)
            os.replace(tmp, file)
            return self._send(200, b'{"ok":true}')
        if path != "/api/data":
            return self._send(404, b'{"error":"not found"}')
        body = self._body()
        if body is None:
            return
        try:
            json.loads(body)
        except ValueError:
            return self._send(400, b'{"error":"invalid json"}')
        tmp = DATA.with_suffix(".tmp")
        tmp.write_bytes(body)
        os.replace(tmp, DATA)          # atomic: no half-written files
        self._send(200, b'{"ok":true}')

    def do_DELETE(self):
        path = urlsplit(self.path).path
        file = self._attachment(path) if path.startswith("/api/attachments/") else None
        if not file or not file.is_file():
            return self._send(404, b'{"error":"not found"}')
        file.unlink()
        self._send(200, b'{"ok":true}')

    def _body(self):
        # The request body, or None after sending an error for a missing, bad or oversized length
        try:
            length = int(self.headers.get("Content-Length", 0))
        except ValueError:
            length = -1
        if length < 0:
            self._send(400, b'{"error":"invalid content-length"}')
            return None
        if length > MAX_BODY:
            self.close_connection = True
            self._send(413, b'{"error":"too large"}')
            return None
        return self.rfile.read(length)

    def _attachment(self, path):
        # Plain file names only: no subdirectories, no "..", no hidden files
        name = unquote(path.removeprefix("/api/attachments/"))
        if not name or name.startswith(".") or "/" in name or "\\" in name:
            return None
        return ATTACHMENTS / name

    def _send(self, code, body, content_type="application/json", headers={}):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        for name, value in headers.items():
            self.send_header(name, value)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
