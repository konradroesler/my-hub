"""Tests for server.py: the host and origin checks, /api/data and /api/attachments.

Each test class runs the real handler on a free port with its own temporary data and site
directories. Requests still send the Host header the server expects (127.0.0.1:8000), since
that's what the host check is about, not the port it happens to listen on.
"""
import http.client
import importlib
import json
import os
import sys
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOST = "127.0.0.1:8000"


class HubTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        tmp = Path(cls.tmp.name)
        (tmp / "site").mkdir()
        (tmp / "site" / "index.html").write_text("<h1>hub</h1>")
        (tmp / "site" / ".secret").write_text("hidden")
        os.environ.update(HUB_SITE=str(tmp / "site"), HUB_DATA=str(tmp / "data"), HUB_PORT="8000")
        sys.path.insert(0, str(ROOT))
        cls.server_module = importlib.reload(importlib.import_module("server"))
        cls.data_file = cls.server_module.DATA
        quiet = type("QuietHandler", (cls.server_module.Handler,), {"log_message": lambda *args: None})
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), quiet)
        cls.port = cls.httpd.server_address[1]
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.tmp.cleanup()

    def setUp(self):
        self.data_file.unlink(missing_ok=True)

    def request(self, method, path, body=None, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        conn.putrequest(method, path, skip_host=True)
        for name, value in {"Host": HOST, **(headers or {})}.items():
            if value is not None:
                conn.putheader(name, value)
        if isinstance(body, str):
            body = body.encode()
        conn.putheader("Content-Length", str(len(body or b"")))
        conn.endheaders(body)
        res = conn.getresponse()
        res.body = res.read()
        conn.close()
        return res


class HostCheck(HubTest):
    def test_local_hosts_allowed(self):
        for host in ("127.0.0.1:8000", "localhost:8000", "LOCALHOST:8000"):
            self.assertEqual(self.request("GET", "/", headers={"Host": host}).status, 200, host)

    def test_tailnet_name_allowed(self):
        self.assertEqual(self.request("GET", "/", headers={"Host": "laptop.example.ts.net"}).status, 200)

    def test_foreign_hosts_rejected(self):
        # DNS rebinding: a foreign name that resolves to 127.0.0.1
        for host in ("evil.example.com:8000", "evil.example.com", "laptop.ts.net:8000", "localhost:9000", ""):
            self.assertEqual(self.request("GET", "/api/data", headers={"Host": host}).status, 403, host)


class OriginCheck(HubTest):
    def test_same_origin_write_allowed(self):
        res = self.request("POST", "/api/data", "{}", {"Origin": f"http://{HOST}"})
        self.assertEqual(res.status, 200)

    def test_write_without_origin_allowed(self):
        self.assertEqual(self.request("POST", "/api/data", "{}").status, 200)

    def test_cross_origin_writes_rejected(self):
        for method in ("POST", "DELETE"):
            res = self.request(method, "/api/data", "{}", {"Origin": "https://evil.example.com"})
            self.assertEqual(res.status, 403, method)
        self.assertFalse(self.data_file.exists())

    def test_cross_origin_read_not_blocked_by_origin(self):
        # Reads are protected by the host check and the browser's same-origin policy instead
        res = self.request("GET", "/api/data", headers={"Origin": "https://evil.example.com"})
        self.assertEqual(res.status, 200)


class DataApi(HubTest):
    def test_empty_object_when_no_file(self):
        res = self.request("GET", "/api/data")
        self.assertEqual((res.status, json.loads(res.body)), (200, {}))

    def test_round_trip(self):
        doc = {"todos": [{"id": 1, "text": "ünïcode ✓"}], "habits": {}}
        self.assertEqual(self.request("POST", "/api/data", json.dumps(doc)).status, 200)
        self.assertEqual(json.loads(self.request("GET", "/api/data").body), doc)

    def test_invalid_json_rejected_and_file_kept(self):
        self.request("POST", "/api/data", '{"keep": true}')
        self.assertEqual(self.request("POST", "/api/data", "{not json").status, 400)
        self.assertEqual(json.loads(self.request("GET", "/api/data").body), {"keep": True})

    def test_no_cache_and_nosniff(self):
        res = self.request("GET", "/api/data")
        self.assertEqual(res.getheader("Cache-Control"), "no-cache")
        self.assertEqual(res.getheader("X-Content-Type-Options"), "nosniff")

    def test_unknown_api_path(self):
        self.assertEqual(self.request("POST", "/api/nope", "{}").status, 404)


class AttachmentsApi(HubTest):
    def test_save_list_load_delete(self):
        name = "test-1 copy.txt"
        url = "/api/attachments/test-1%20copy.txt"
        self.assertEqual(self.request("POST", url, "hello").status, 200)
        self.assertIn(name, json.loads(self.request("GET", "/api/attachments").body))
        res = self.request("GET", url)
        self.assertEqual((res.status, res.body), (200, b"hello"))
        self.assertEqual(self.request("DELETE", url).status, 200)
        self.assertEqual(self.request("GET", url).status, 404)
        self.assertEqual(self.request("DELETE", url).status, 404)

    def test_served_sandboxed(self):
        self.request("POST", "/api/attachments/test-page.html", "<script>alert(1)</script>")
        res = self.request("GET", "/api/attachments/test-page.html")
        self.assertEqual(res.getheader("Content-Security-Policy"), "sandbox")
        self.assertEqual(res.getheader("Content-Type"), "text/html")

    def test_invalid_names_rejected(self):
        for name in (".hidden", "..%2Fdata.json", "a%2Fb", "a%5Cb", ""):
            self.assertEqual(self.request("POST", f"/api/attachments/{name}", "x").status, 400, name)

    def test_hidden_files_not_listed(self):
        self.request("POST", "/api/attachments/test-x.png", "x")
        self.assertTrue(all(not n.startswith(".") for n in json.loads(self.request("GET", "/api/attachments").body)))


class StaticFiles(HubTest):
    def test_serves_site(self):
        res = self.request("GET", "/")
        self.assertEqual((res.status, res.body), (200, b"<h1>hub</h1>"))

    def test_hidden_paths_not_served(self):
        for path in ("/.secret", "/.git/config", "/%2Esecret"):
            self.assertEqual(self.request("GET", path).status, 404, path)


class RequestBody(HubTest):
    def test_too_large_rejected(self):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        conn.putrequest("POST", "/api/data", skip_host=True)
        conn.putheader("Host", HOST)
        conn.putheader("Content-Length", str(self.server_module.MAX_BODY + 1))
        conn.endheaders()
        self.assertEqual(conn.getresponse().status, 413)
        conn.close()

    def test_bad_content_length_rejected(self):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        conn.putrequest("POST", "/api/data", skip_host=True)
        conn.putheader("Host", HOST)
        conn.putheader("Content-Length", "abc")
        conn.endheaders()
        self.assertEqual(conn.getresponse().status, 400)
        conn.close()


if __name__ == "__main__":
    unittest.main()
