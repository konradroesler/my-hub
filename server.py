import json
import os
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit, unquote

HERE = Path(__file__).resolve().parent
SITE = Path(os.environ.get("HUB_SITE", HERE.parent / "applets")).expanduser()
DATA = Path(os.environ.get("HUB_DATA", HERE / "data")).expanduser() / "data.json"
DATA.parent.mkdir(parents=True, exist_ok=True)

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
        if urlsplit(self.path).path == "/api/data":
            return self._send(200, DATA.read_bytes() if DATA.exists() else b"{}")
        super().do_GET() 

    def do_POST(self):
        if urlsplit(self.path).path != "/api/data":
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
