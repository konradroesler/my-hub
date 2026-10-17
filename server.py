import json
import os
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path

ROOT = Path(__file__).parent
WEBSITE = ROOT / ".." / "repos" / "applets"
DATA = ROOT / "data" / "data.json"
DATA.parent.mkdir(exist_ok=True)

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEBSITE), **kwargs)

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
