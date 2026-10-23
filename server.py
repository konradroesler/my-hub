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

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(SITE), **kwargs)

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
            return self._send(200, file.read_bytes(), mimetypes.guess_type(file.name)[0] or "application/octet-stream")
        super().do_GET()

    def do_POST(self):
        path = urlsplit(self.path).path
        if path.startswith("/api/attachments/"):
            file = self._attachment(path)
            if not file:
                return self._send(400, b'{"error":"invalid name"}')
            tmp = file.with_name("." + file.name + ".tmp")
            tmp.write_bytes(self._body())
            os.replace(tmp, file)
            return self._send(200, b'{"ok":true}')
        if path != "/api/data":
            return self._send(404, b'{"error":"not found"}')
        body = self._body()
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
        return self.rfile.read(int(self.headers.get("Content-Length", 0)))

    def _attachment(self, path):
        # Plain file names only: no subdirectories, no "..", no hidden files
        name = unquote(path.removeprefix("/api/attachments/"))
        if not name or name.startswith(".") or "/" in name or "\\" in name:
            return None
        return ATTACHMENTS / name

    def _send(self, code, body, content_type="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

ThreadingHTTPServer(("127.0.0.1", 8000), Handler).serve_forever()
