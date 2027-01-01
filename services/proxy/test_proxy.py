"""Runs a real Nginx on ports of its own, with a stand-in dashboard and backend. Needs no root: `python3 test_proxy.py`."""

import base64
import http.client
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
FOLDER = Path(tempfile.mkdtemp(prefix="portslash-test-"))
NGINX = shutil.which("nginx", path="/usr/sbin:/usr/bin:/opt/homebrew/bin:/usr/local/bin")
RUN = f"{NGINX} -p {FOLDER} -c {FOLDER}/nginx.conf"
os.environ |= {
    "PORTSLASH_FOLDER": str(FOLDER / "state"),
    "PORTSLASH_CONFIG": str(FOLDER / "portslash.conf"),
    "PORTSLASH_NGINX_TEST": f"{RUN} -t",
    "PORTSLASH_CERTIFICATES": str(FOLDER / "live"),
    "PORTSLASH_CHALLENGES": str(FOLDER / "challenges"),
    "PORTSLASH_CERTBOT": f"{FOLDER}/certbot",
    "PORTSLASH_DASHBOARD_ENV": str(FOLDER / "dashboard.env"),
    "PORTSLASH_DASHBOARD_RESTART": f"touch {FOLDER}/restarted",
    "PORTSLASH_NGINX_RELOAD": f"{RUN} -s reload",
    "PORTSLASH_STREAMS": str(FOLDER / "stream.conf"),
    "PORTSLASH_STREAMS_INCLUDE": str(FOLDER / "stream-include"),
    # A firewall of its own, and no limit from the user that runs the tests.
    "PORTSLASH_UFW": f"{sys.executable} {FOLDER}/ufw.py",
    "PORTSLASH_UFW_SETTINGS": str(FOLDER / "ufw.conf"),
    "PORTSLASH_LOWEST_PORT": "1",
}
# TCP and UDP need a module of Nginx that not every computer has.
STREAM_MODULE = next((path for path in map(Path, ("/usr/lib/nginx/modules/ngx_stream_module.so", "/usr/lib64/nginx/modules/ngx_stream_module.so")) if path.exists()), None)
sys.path.insert(0, str(HERE))

import backends  # noqa: E402
import ctl  # noqa: E402
import store  # noqa: E402
from problem import Problem  # noqa: E402

SIGNED_IN = "__Secure-portslash.session_token=good"


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


class Quiet(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *_):
        pass

    def reply(self, status: int, body: bytes = b"", **headers: str):
        self.send_response(status)
        for name, value in headers.items():
            self.send_header(name.replace("_", "-"), value)
        if status != 204:
            self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def workers() -> set[str]:
    """The workers of our Nginx that still take visitors."""
    master = (FOLDER / "pid").read_text().strip()
    found = subprocess.run(["ps", "--ppid", master, "-o", "pid=,args="], capture_output=True, text=True).stdout.splitlines()
    return {line.split()[0] for line in found if "shutting down" not in line}


class Dashboard(Quiet):
    def do_GET(self):
        if self.path != "/portslash/api/gate":
            return self.reply(200, json.dumps({"dashboard": self.path, "cookie": self.headers.get("Cookie")}).encode())
        if self.headers.get("RSC"):
            return self.reply(307, Location=self.path)  # as Next.js does
        if SIGNED_IN not in self.headers.get("Cookie", ""):
            return self.reply(401)
        only = self.headers.get_all("X-Portslash-Only")
        if only and "ann@example.com" not in ",".join(only).split(","):
            return self.reply(403, X_Portslash_User="ann@example.com")
        return self.reply(204, X_Portslash_User="ann@example.com")


class App(Quiet):
    def do_GET(self):
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        path = self.path.removeprefix("/shop")
        if path == "/move":
            return self.reply(302, Location="/login")
        if path == "/move-full":
            return self.reply(302, Location=f"https://{self.headers['Host']}/login")
        if path == "/move-aware":
            return self.reply(302, Location="/shop/login")
        if path == "/cookie":
            return self.reply(200, Set_Cookie="a=1; Path=/", Service_Worker_Allowed="/")
        if path == "/own-401":
            return self.reply(401, b"mine")
        self.reply(200, json.dumps({"path": self.path, "method": self.command, "headers": {k.lower(): v for k, v in self.headers.items()}}).encode())

    do_POST = do_GET


def serve(handler, port: int = 0) -> ThreadingHTTPServer:
    server = ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


@unittest.skipUnless(NGINX, "Nginx is not installed")
class ProxyTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.port, cls.dashboard, cls.app = free_port(), serve(Dashboard), serve(App)
        cls.backend = f"localhost:{cls.app.server_port}"
        paths = "".join(f"{kind}_temp_path {FOLDER}/tmp-{kind};" for kind in ("client_body", "proxy", "fastcgi", "uwsgi", "scgi"))
        (FOLDER / "nginx.conf").write_text(
            f"pid {FOLDER}/pid; error_log {FOLDER}/error.log; events {{}} http {{ access_log off; {paths} include {FOLDER}/portslash.conf*; }}"
        )
        (FOLDER / "portslash.conf").write_text(f"server {{ listen 127.0.0.1:{free_port()}; }}")
        subprocess.run([*RUN.split()], check=True, capture_output=True)
        store.handle({"action": "settings", "tunnel_port": cls.port, "dashboard_port": cls.dashboard.server_port})

    @classmethod
    def tearDownClass(cls):
        subprocess.run([*RUN.split(), "-s", "stop"], capture_output=True)
        shutil.rmtree(FOLDER, ignore_errors=True)

    def tearDown(self):
        for route in store.handle({"action": "list"})["routes"]:
            store.handle({"action": "remove", "name": route["name"]})

    def do(self, action: str, **request) -> dict:
        before = workers()
        done = store.handle({"action": action, **request})
        # Nginx starts its new workers in the background, and on a busy computer the old ones answer for a while.
        until = time.monotonic() + 3
        while before & workers() and time.monotonic() < until:
            time.sleep(0.02)
        time.sleep(0.25)
        return done

    def add(self, name: str = "shop", **request) -> dict:
        return self.do("add", **{"name": name, "backend": self.backend, "access": "public", **request})

    def get(self, path: str, method: str = "GET", body: str | None = None, **headers: str):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        connection.request(method, path, body, {name.replace("_", "-"): value for name, value in headers.items()})
        response = connection.getresponse()
        text = response.read().decode()
        connection.close()
        return response.status, response.headers, json.loads(text) if text.startswith("{") else text

    def refused(self, words: str, action: str, **request):
        with self.assertRaises(Problem) as caught:
            store.handle({"action": action, **request})
        self.assertIn(words, str(caught.exception))

    # --- Reaching a backend

    def test_app_gets_its_own_path(self):
        self.add()
        self.assertEqual(self.get("/shop")[1]["Location"], "/shop/")
        _, _, seen = self.get("/shop/a/b?q=1&r=2")
        self.assertEqual(seen["path"], "/a/b?q=1&r=2")
        self.assertEqual(seen["headers"]["x-forwarded-prefix"], "/shop")
        self.assertEqual(self.get("/shop/form", "POST", "x=1")[2]["method"], "POST")
        self.assertEqual(self.get("/shopping/")[0], 404)

    def test_redirects_and_cookies_stay_in_the_app(self):
        self.add()
        for path in ("move", "move-full", "move-aware"):
            self.assertEqual(self.get(f"/shop/{path}")[1]["Location"], "/shop/login", path)
        _, headers, _ = self.get("/shop/cookie")
        self.assertEqual(headers["Set-Cookie"], "a=1; Path=/shop/")
        self.assertIsNone(headers["Service-Worker-Allowed"])

    def test_keep_prefix(self):
        self.add(keep_prefix=True)
        self.assertEqual(self.get("/shop")[2]["path"], "/shop")
        self.assertEqual(self.get("/shop/a%2Fb?q=1")[2]["path"], "/shop/a%2Fb?q=1")

    def test_route_on_root(self):
        self.assertEqual(self.get("/")[1]["Location"], "/portslash")
        self.add("/")
        self.add("off", enabled=False)
        self.assertEqual(self.get("/a")[2]["path"], "/a")
        self.assertEqual(self.get("/a", Service_Worker="script")[0], 403)
        self.assertEqual(self.get("/off/")[0], 404)
        self.assertEqual(self.get("/portslash/x")[2]["dashboard"], "/portslash/x")

    def test_websocket_headers(self):
        self.add()
        seen = self.get("/shop/", Connection="Upgrade", Upgrade="websocket")[2]["headers"]
        self.assertEqual((seen["connection"], seen["upgrade"]), ("upgrade", "websocket"))

    def test_backend_that_is_down(self):
        self.add(backend=str(free_port()))
        status, _, text = self.get("/shop/")
        self.assertEqual(status, 502)
        self.assertIn("not answering", text)

    # --- Several servers

    def test_servers_take_turns_and_cover_for_each_other(self):
        second = serve(App)
        self.add(more=[f"127.0.0.1:{second.server_port}"])
        seen = {self.get("/shop/a")[2]["headers"]["x-forwarded-prefix"] for _ in range(4)}
        self.assertEqual(seen, {"/shop"})
        config = (FOLDER / "portslash.conf").read_text()
        self.assertIn(f"server 127.0.0.1:{second.server_port} ", config)
        self.assertEqual(store.handle({"action": "list"})["routes"][0]["more"], [f"http://127.0.0.1:{second.server_port}"])
        self.assertEqual(store.handle({"action": "status"})["servers"]["shop"], [True, True])
        second.shutdown()
        second.server_close()
        self.assertEqual([self.get("/shop/a")[0] for _ in range(6)], [200] * 6)
        self.assertEqual(store.handle({"action": "status"}), {"up": {"shop": True}, "servers": {"shop": [True, False]}, "services": {}})

    # --- Advanced settings

    def test_defaults_write_nothing_of_their_own(self):
        self.add()
        config = (FOLDER / "portslash.conf").read_text()
        for line in ("proxy_buffering on;", "proxy_request_buffering", "proxy_connect_timeout 60s;"):
            self.assertNotIn(line, config)
        self.assertEqual(config.count("proxy_set_header X-Portslash-User $portslash_user;"), 1)

    def test_advanced_settings(self):
        self.add(buffering=True, request_buffering=False, connect_timeout=9)
        config = (FOLDER / "portslash.conf").read_text()
        for line in ("proxy_buffering on;", "proxy_request_buffering off;", "proxy_connect_timeout 9s;"):
            self.assertIn(line, config)
        self.assertEqual(self.get("/shop/form", "POST", "x=1")[2]["method"], "POST")
        for change in ({"connect_timeout": 76}, {"connect_timeout": "5"}, {"buffering": "on"}):
            self.refused("", "edit", name="shop", **change)

    def test_extra_headers_keep_the_protection(self):
        self.add(headers=[{"name": "X-Api-Key", "value": "abc 123 #=/:,"}])
        seen = self.get("/shop/a", Cookie="portslash.session_token=secret; mine=1", X_Portslash_User="boss@example.com", X_Api_Key="from-visitor")[2]["headers"]
        self.assertEqual(seen["x-api-key"], "abc 123 #=/:,")
        self.assertEqual(seen["cookie"], "mine=1")
        self.assertNotEqual(seen.get("x-portslash-user"), "boss@example.com")
        self.assertEqual(seen["x-forwarded-prefix"], "/shop")
        self.assertEqual(seen["host"], f"127.0.0.1:{self.port}")
        backup = store.handle({"action": "export"})["file"]
        store.handle({"action": "remove", "name": "shop"})
        self.do("import", file=backup)
        self.assertEqual(store.handle({"action": "list"})["routes"][0]["headers"], [{"name": "X-Api-Key", "value": "abc 123 #=/:,"}])

    def test_headers_that_try_something(self):
        self.add()
        before = (FOLDER / "portslash.conf").read_text()
        for value in ("a\nb", "a\n", "a\r", "a;b", "a{b", "a}b", 'a"b', "a'b", "$host", "a\\", "\0", "é", "", "  ", "a" * 501, None, 5):
            with self.subTest(value=value):
                self.refused("value of X-Test", "edit", name="shop", headers=[{"name": "X-Test", "value": value}])
        for name in ("X Test", "X-Test\n", "X-Test;", "X_Test", "X-Test:", "", None):
            with self.subTest(name=name):
                self.refused("header name", "edit", name="shop", headers=[{"name": name, "value": "a"}])
        for name in ("Host", "COOKIE", "Authorization", "X-Forwarded-For", "x-forwarded-proto", "X-Real-IP", "X-Portslash-User", "Upgrade", "Connection", "Content-Length", "Transfer-Encoding", "Proxy-Authorization"):
            with self.subTest(name=name):
                self.refused("looks after", "edit", name="shop", headers=[{"name": name, "value": "a"}])
        self.refused("twice", "edit", name="shop", headers=[{"name": "X-A", "value": "a"}, {"name": "x-a", "value": "b"}])
        self.refused("at most", "edit", name="shop", headers=[{"name": f"X-{i}", "value": "a"} for i in range(21)])
        self.refused("as a list", "edit", name="shop", headers="X-A: b")
        self.assertEqual((FOLDER / "portslash.conf").read_text(), before)

    def test_one_server_has_no_upstream(self):
        self.add()
        self.assertNotIn("upstream portslash.", (FOLDER / "portslash.conf").read_text())
        self.assertEqual(store.handle({"action": "status"})["servers"], {})

    def test_same_visitor_same_server(self):
        self.add(more=[f"127.0.0.1:{free_port()}"], sticky=True)
        self.assertIn("hash $portslash_client consistent;", (FOLDER / "portslash.conf").read_text())
        self.assertEqual(self.get("/shop/a")[0], 200)

    def test_who_can_open_it_is_the_same_with_several_servers(self):
        second = serve(App)
        self.addCleanup(second.server_close)
        self.addCleanup(second.shutdown)
        self.add(access="login", people=["bob@example.com"], more=[f"127.0.0.1:{second.server_port}"])
        for _ in range(3):
            self.assertEqual(self.get("/shop/a", Cookie=SIGNED_IN)[0], 403)
            self.assertEqual(self.get("/shop/a")[0], 401)

    def test_more_servers_are_checked(self):
        self.add()
        for bad, words in (
            ("4001", "as a list"),
            (["bad;host"], "without a path"),
            (["a b"], "without a path"),
            ([self.backend], "twice"),
            (["https://127.0.0.1:9"], "all http or all https"),
            ([str(self.port)], "portslash itself"),
            ([str(port) for port in range(5000, 5010)], "10 servers"),
        ):
            self.refused(words, "edit", name="shop", more=bad)
        self.assertEqual(store.handle({"action": "list"})["routes"][0]["more"], [])
        self.do("edit", name="shop", more=["127.0.0.1:9"])
        self.refused("all http or all https", "edit", name="shop", backend="https://127.0.0.1:8")
        backup = store.handle({"action": "export"})["file"]
        self.assertEqual(backup["routes"][0]["more"], ["http://127.0.0.1:9"])
        self.do("remove", name="shop")
        self.do("import", file=backup)
        self.assertEqual(store.handle({"action": "list"})["routes"][0]["more"], ["http://127.0.0.1:9"])

    # --- Who can open it

    def test_login(self):
        self.add(access="login")
        status, headers, _ = self.get("/shop/a?q=1&r=2", Accept="text/html")
        self.assertEqual((status, headers["Location"]), (302, "/portslash/open/shop/a?q=1&r=2"))
        self.assertEqual(self.get("/shop/a")[0], 401)
        self.assertEqual(self.get("/shop/a", "POST", "x=1", Accept="text/html")[0], 401)
        self.assertEqual(self.get("/portslash/_gate", Cookie=SIGNED_IN)[0], 404)
        _, _, seen = self.get("/shop/a", Cookie=SIGNED_IN, X_Portslash_User="boss@example.com")
        self.assertEqual(seen["headers"]["x-portslash-user"], "ann@example.com")
        self.assertEqual(self.get("/shop/a", "POST", "x=1", Cookie=SIGNED_IN)[2]["method"], "POST")
        self.assertEqual(self.get("/shop/own-401", Cookie=SIGNED_IN)[2], "mine")
        # The app is a Next.js app too: what its links send is for the app, not for the gate.
        self.assertEqual(self.get("/shop/a", Cookie=SIGNED_IN, RSC="1")[2]["headers"]["rsc"], "1")

    def test_only_some_people(self):
        self.add(access="login", people=["Bob@Example.com"])
        self.add("mine", access="login", people=["ann@example.com"])
        self.add("all", access="login")
        status, _, text = self.get("/shop/a", Cookie=SIGNED_IN, Accept="text/html")
        self.assertEqual(status, 403)
        self.assertIn("signed in as ann@example.com", text)
        # Nobody names the list but Nginx.
        self.assertEqual(self.get("/shop/a", Cookie=SIGNED_IN, X_Portslash_Only="ann@example.com")[0], 403)
        self.assertEqual(self.get("/shop/a", "POST", "x=1", Cookie=SIGNED_IN)[0], 403)
        self.assertEqual(self.get("/portslash/_gate/shop", Cookie=SIGNED_IN)[0], 404)
        self.assertEqual(self.get("/shop/a", Accept="text/html")[0], 302)
        for path in ("/mine/", "/all/"):
            self.assertEqual(self.get(path, Cookie=SIGNED_IN)[0], 200, path)
        # The list stays with the route.
        route = self.do("edit", name="shop", new_name="store")["route"]
        self.assertEqual(route["people"], ["bob@example.com"])
        self.assertEqual(self.get("/store/a", Cookie=SIGNED_IN)[0], 403)
        self.do("edit", name="store", enabled=False)
        self.do("edit", name="store", enabled=True)
        backup = self.do("list") and store.handle({"action": "export"})["file"]
        self.do("remove", name="store")
        self.do("import", file=backup)
        self.assertEqual(self.get("/store/a", Cookie=SIGNED_IN)[0], 403)
        self.assertEqual(store.CONFIG.stat().st_mode & 0o077, 0)
        # Another kind of access keeps the list, and says so when it is new.
        self.assertIn("only counts", self.do("edit", name="store", access="public", people=["bob@example.com"])["warnings"][0])
        self.assertEqual(self.get("/store/a")[0], 200)
        self.do("edit", name="store", access="login", people=[])
        self.assertEqual(self.get("/store/a", Cookie=SIGNED_IN)[0], 200)

    def test_most_people(self):
        people = [f"person-{i:03}.with.a.long.address@example.com" for i in range(100)]
        self.add(access="login", people=[*people[:99], "ann@example.com"])
        self.assertEqual(self.get("/shop/", Cookie=SIGNED_IN)[0], 200)
        self.refused("100 people", "edit", name="shop", people=[*people, "one-more@example.com"])
        self.refused("fewer", "edit", name="shop", people=[f"{i:03}{'x' * 90}@example.com" for i in range(100)])

    def test_people_are_addresses_only(self):
        self.add(access="login")
        before = store.STATE.read_text(), store.CONFIG.read_text()
        for bad in ('a@b.co"; return 200; #', "a$x@b.co", "a;@b.co", "a b@c.co", "a@b.co\n", "a\\@b.co", "nobody", "", 5):
            with self.subTest(person=bad), self.assertRaises(Problem):
                store.handle({"action": "edit", "name": "shop", "people": [bad]})
        self.refused("email addresses", "edit", name="shop", people="ann@example.com")
        self.assertEqual((store.STATE.read_text(), store.CONFIG.read_text()), before)

    def test_login_covers_every_way_in(self):
        self.add(access="login")
        self.add("kept", access="login", keep_prefix=True)
        for path in ("//shop/a", "/x/../shop/a", "/%73hop/a", "/shop/..%2fshop/a", "/kept", "/kept/a"):
            self.assertEqual(self.get(path)[0], 401, path)

    def test_apps_never_see_our_cookies(self):
        self.add()
        ours = "; ".join(f"portslash.c{i}=secret" for i in range(6))
        _, _, seen = self.get("/shop/", Cookie=f"a=1; {SIGNED_IN}; notportslash.b=2; {ours}; c=3", X_Portslash_User="boss@example.com")
        self.assertEqual(seen["headers"]["cookie"], "a=1; notportslash.b=2; c=3")
        self.assertNotIn("x-portslash-user", seen["headers"])
        many = "; ".join(f"portslash.c{i}=secret" for i in range(30))
        self.assertNotIn("secret", str(self.get("/shop/", Cookie=f"a=1; {many}")[2]))
        self.assertIn("good", self.get("/portslash/", Cookie=SIGNED_IN)[2]["cookie"])

    def test_dashboard_down_closes_only_login_routes(self):
        self.add("open")
        self.add(access="login")
        self.do("settings", dashboard_port=free_port())
        try:
            status, _, text = self.get("/shop/", Cookie=SIGNED_IN)
            self.assertEqual(status, 503)
            self.assertIn("Sign-in is not available", text)
            self.assertEqual(self.get("/open/")[0], 200)
        finally:
            self.do("settings", dashboard_port=self.dashboard.server_port)

    def test_password(self):
        def key(password: str) -> str:
            return "Basic " + base64.b64encode(f"guest:{password}".encode()).decode()

        done = self.add(access="password", password={"user": "guest", "password": "long enough"})
        self.assertEqual(done["route"]["password"], {"user": "guest"})
        self.assertEqual(self.get("/shop/")[0], 401)
        self.assertEqual(self.get("/shop/", Authorization=key("wrong"))[0], 401)
        self.assertNotIn("authorization", self.get("/shop/", Authorization=key("long enough"))[2]["headers"])
        self.do("edit", name="shop", password={"user": "guest", "password": "another one"})
        self.assertEqual(self.get("/shop/", Authorization=key("long enough"))[0], 401)
        self.assertEqual(self.get("/shop/", Authorization=key("another one"))[0], 200)
        self.assertEqual(len(list(store.PASSWORDS.iterdir())), 1)
        self.do("edit", name="shop", access="public")
        self.assertEqual(list(store.PASSWORDS.iterdir()), [])
        self.refused("needs a username", "edit", name="shop", access="password")

    # --- Changing routes

    def test_login_is_the_default(self):
        self.assertEqual(store.handle({"action": "add", "name": "shop", "backend": self.backend})["route"]["access"], "login")

    def test_change_backend(self):
        other = serve(App)
        self.add(backend=str(free_port()))
        self.do("edit", name="shop", backend=f"http://127.0.0.1:{other.server_port}/")
        self.assertEqual(self.get("/shop/a")[2]["path"], "/a")
        other.shutdown()
        other.server_close()

    def test_edit_and_rename_at_once(self):
        self.add(access="password", password={"user": "ana", "password": "long enough"})
        with self.assertRaises(Problem):
            self.do("edit", name="shop", new_name="Not A Name", max_upload_mb=7)
        self.assertEqual(self.do("list")["routes"][0]["max_upload_mb"], None)
        # Only the username that it has: the password stays. Another username needs a password.
        route = self.do("edit", name="shop", new_name="store", password={"user": "ana"}, max_upload_mb=7)["route"]
        self.assertEqual((route["name"], route["old_names"], route["max_upload_mb"]), ("store", ["shop"], 7))
        self.assertEqual(self.get("/store/a", Authorization="Basic " + base64.b64encode(b"ana:long enough").decode())[0], 200)
        with self.assertRaises(Problem):
            self.do("edit", name="store", password={"user": "eva"})

    def test_rename(self):
        self.add(max_upload_mb=7)
        self.assertEqual(self.do("rename", name="shop", new_name="store")["route"]["max_upload_mb"], 7)
        self.assertEqual(self.get("/store/a")[2]["path"], "/a")
        status, headers, _ = self.get("/shop/a%2Fb?q=1")
        self.assertEqual((status, headers["Location"]), (307, "/store/a%2Fb?q=1"))
        self.do("rename", name="store", new_name="market")
        self.assertEqual(self.get("/shop/a")[1]["Location"], "/market/a")
        self.do("rename", name="market", new_name="shop")
        self.assertEqual(self.get("/shop/a")[0], 200)
        self.assertIn("no longer redirects", self.add("store")["warnings"][0])
        self.assertEqual(self.get("/store/a")[0], 200)
        self.do("rename", name="shop", new_name="last", redirect=False)
        self.assertEqual(self.get("/shop/a")[0], 404)

    def test_off_and_expiry(self):
        self.add(expires_in=60)
        self.do("tick")
        self.assertEqual(self.get("/shop/")[0], 200)
        state = json.loads(store.STATE.read_text())
        state["routes"][0]["expires_at"] = int(time.time()) - 1
        store.STATE.write_text(json.dumps(state))
        self.do("tick")
        self.assertEqual(self.get("/shop/")[0], 404)
        self.assertIsNone(self.do("edit", name="shop", enabled=True)["route"]["expires_at"])
        self.assertEqual(self.get("/shop/")[0], 200)

    def test_upload_limit(self):
        self.add(max_upload_mb=1)
        self.assertEqual(self.get("/shop/", "POST", "x" * 900_000)[0], 200)
        self.assertEqual(self.get("/shop/", "POST", "x" * 1_100_000)[0], 413)

    def test_refused_by_nginx_changes_nothing(self):
        self.add()
        before = store.STATE.read_text(), store.CONFIG.read_text()
        broken = FOLDER / "portslash.conf.other"
        broken.write_text("nonsense;")
        try:
            self.refused("nothing was changed", "add", name="second", backend=self.backend)
        finally:
            broken.unlink()
        self.assertEqual((store.STATE.read_text(), store.CONFIG.read_text()), before)
        self.assertEqual(self.get("/shop/")[0], 200)

    def test_two_changes_at_once(self):
        threads = [threading.Thread(target=store.handle, args=({"action": "add", "name": f"r{i}", "backend": "4001"},)) for i in range(8)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(len(store.handle({"action": "list"})["routes"]), 8)

    def test_500_routes(self):
        state = store.load()
        self.add("r0", access="login")
        first = store.load()["routes"][0]
        store.STATE.write_text(json.dumps(state | {"routes": [{**first, "name": f"r{i:03}"} for i in range(500)]}))
        start = time.monotonic()
        store.handle({"action": "add", "name": "shop", "backend": self.backend, "access": "public"})
        while self.get("/shop/")[0] != 200:
            time.sleep(0.05)
        took = time.monotonic() - start
        store.STATE.write_text(json.dumps(state))
        store.handle({"action": "settings"})
        self.assertLess(took, 5)

    # --- What is refused

    def test_names(self):
        self.add()
        for name in ("portslash", "/portslash/", "Shop", "a b", "a/b", "-a", "a" * 41, "a;", "a\nb", "é", "..", None, 5):
            with self.subTest(name=name), self.assertRaises(Problem):
                store.handle({"action": "add", "name": name, "backend": self.backend})
        self.refused("exists already", "add", name="shop", backend=self.backend)
        self.refused("no route", "remove", name="other")

    def test_backends(self):
        for good, want in {"4001": ("http", "localhost", 4001), "https://nas.lan": ("https", "nas.lan", 443), "[::1]:80/": ("http", "[::1]", 80)}.items():
            self.assertEqual(backends.parse(good), want)
        own = f"127.0.0.1:{self.port}"
        for bad in ("", None, "localhost:4001/path", "a;b", "a{b", "$host", "a b:1", "ftp://a", "x:99999", "user@host:1", "a:1\nb",
                    "169.254.169.254", "2852039166:80", "[::ffff:a9fe:a9fe]:80", "[fe80::1]:80", "does-not-exist.invalid:80", own, f"0.0.0.0:{self.port}"):
            with self.subTest(backend=bad), self.assertRaises(Problem):
                store.handle({"action": "add", "name": "bad", "backend": bad})

    def test_running_apps(self):
        silent = socket.socket()  # listens, but is no web app
        silent.bind(("127.0.0.1", 0))
        silent.listen()
        self.addCleanup(silent.close)
        ports = lambda: {app["port"] for app in store.handle({"action": "running"})["apps"]}
        self.assertIn(self.app.server_port, ports())
        self.assertNotIn(silent.getsockname()[1], ports())
        # Never portslash itself: its dashboard answers HTTP too.
        self.assertFalse(ports() & {self.port, self.dashboard.server_port})
        self.add()
        self.assertNotIn(self.app.server_port, ports())

    def test_program_names(self):
        line = lambda name: f'users:(("{name}",pid={os.getpid()},fd=3))'
        self.assertEqual(backends.program_name(line("next-server (v16")), "next-server")
        self.assertEqual(backends.program_name(line("MainThread")), Path(os.readlink("/proc/self/exe")).name)
        self.assertEqual(backends.program_name(""), "")

    # --- The door of the dashboard

    def test_ctl(self):
        self.assertEqual(ctl.answer(b'{"action":"list"}\n')["routes"], [])
        self.assertEqual(ctl.answer(b'{"action":"add","name":"A"}\n')["field"], "name")
        for line in (b"", b"nonsense", b"[]", b'{"action":"load"}', b" " * (ctl.LONGEST + 1)):
            self.assertFalse(ctl.answer(line)["ok"])
        self.assertTrue(ctl.answer(json.dumps({"action": "test-backend", "backend": self.backend}).encode())["up"])

    def test_terminal(self):
        def run(*words: str, typed: str = "") -> subprocess.CompletedProcess:
            return subprocess.run([str(HERE / "portslash"), *words], input=typed, capture_output=True, text=True)

        self.assertIn("Done: /shop", run("add", "shop", self.backend, "--password", "guest", "--for", "2h", typed="long enough\n").stdout)
        self.assertRegex(run("list").stdout, r"/shop/ .*password +up, closes in 2h")
        self.assertEqual(json.loads(run("list", "--json").stdout)[0]["password"], {"user": "guest"})
        self.assertIn(", off", run("off", "shop").stdout)
        self.assertIn("Done: /store", run("rename", "shop", "store").stdout)
        self.assertIn("Removed", run("remove", "store").stdout)
        self.assertEqual((run("remove", "store").returncode, run("remove", "store").stderr), (1, "Not done: There is no route /store.\n"))


class StreamRuleTest(unittest.TestCase):
    """The rules, and what is written. No Nginx needed."""

    state = {**store.routes.START, "services": []}
    good = {"action": "service-add", "name": "db", "port": 15432, "servers": ["127.0.0.1:5432"], "allow": ["203.0.113.7"]}

    def change(self, state, **request):
        new = json.loads(json.dumps(state))
        return new, store.streams.ACTIONS[request.pop("action")](new, request)

    def test_written(self):
        new, _ = self.change(self.state, **{**self.good, "protocol": "both", "allow": ["203.0.113.7", "10.1.2.3/24"]})
        written = store.nginx.write_streams(new)
        for line in ("listen 15432;", "listen 15432 udp;", "server 127.0.0.1:5432 max_fails=1", "allow 10.1.2.0/24;", "allow 203.0.113.7/32;", "deny all;"):
            self.assertIn(line, written)
        new, _ = self.change(new, action="service-edit", name="db", anyone=True, enabled=True)
        self.assertNotIn("deny all", store.nginx.write_streams(new))
        new, _ = self.change(new, action="service-edit", name="db", enabled=False)
        self.assertNotIn("stream {", store.nginx.write_streams(new))

    def test_refused(self):
        for change, words in (
            ({"port": 22}, "kept for SSH"),
            ({"port": 443}, "kept for SSH"),
            ({"port": 8080}, "kept for SSH"),
            ({"port": 70000}, "whole number"),
            ({"servers": []}, "at least one server"),
            ({"servers": ["192.0.2.1"]}, "with its port"),
            ({"servers": ["8080"]}, "belongs to portslash"),
            ({"servers": ["127.0.0.1:3000"]}, "belongs to portslash"),
            ({"servers": ["15432"]}, "round in circles"),
            ({"servers": ["192.0.2.1:5; drop"]}, "without a path"),
            ({"servers": ["a b:1"]}, "without a path"),
            ({"allow": []}, "at least one IP address"),
            ({"allow": ["1.2.3.4; allow all"]}, "not an IP address"),
            ({"allow": ["fe80::1%eth0;"]}, "not an IP address"),
            ({"protocol": "icmp"}, "TCP, UDP or both"),
            ({"name": "a;b"}, "small letters"),
        ):
            with self.subTest(change), self.assertRaises(Problem) as caught:
                self.change(self.state, **{**self.good, **change})
            self.assertIn(words, str(caught.exception))
        new, _ = self.change(self.state, **self.good)
        with self.assertRaises(Problem) as caught:
            self.change(new, **{**self.good, "name": "other"})
        self.assertIn("uses port 15432", str(caught.exception))
        with self.assertRaises(Problem) as caught:
            self.change(new, **{**self.good, "name": "other", "port": 15433, "servers": ["15432"]})
        self.assertIn("round in circles", str(caught.exception))
        with socket.socket() as taken:
            taken.bind(("127.0.0.1", 0))
            taken.listen()
            with self.assertRaises(Problem) as caught:
                self.change(self.state, **{**self.good, "port": taken.getsockname()[1]})
            self.assertIn("Another program", str(caught.exception))


# Keeps the rules in a file, and writes them as `ufw show added` does.
FAKE_UFW = """
import sys
from pathlib import Path
file = Path(__file__).with_name("rules")
rules = file.read_text().splitlines() if file.exists() else []
words = sys.argv[1:]
if words == ["show", "added"]:
    print("\\n".join(["Added user rules:", *rules]))
    sys.exit()
delete = words[0] == "delete"
words = words[delete:]
if "comment" in words:
    words = words[:words.index("comment")] + ["comment", "'portslash'"]
plain = " ".join(["ufw", *words])
rules = [rule for rule in rules if rule.split(" comment ")[0] != plain.split(" comment ")[0]]
file.write_text("\\n".join(rules if delete else [*rules, plain]))
"""


class FirewallTest(unittest.TestCase):
    def setUp(self):
        FOLDER.mkdir(parents=True, exist_ok=True)
        (FOLDER / "ufw.py").write_text(FAKE_UFW)
        (FOLDER / "ufw.conf").write_text("ENABLED=yes\n")
        (FOLDER / "rules").unlink(missing_ok=True)

    def rules(self) -> list[str]:
        return [line.split(" comment ")[0] for line in (FOLDER / "rules").read_text().splitlines()]

    def service(self, **fields) -> dict:
        return {"name": "db", "protocol": "tcp", "port": 15432, "allow": ["203.0.113.7/32"], "enabled": True, "servers": [], **fields}

    def test_opens_and_closes_only_its_own(self):
        (FOLDER / "rules").write_text("ufw allow 5000/tcp")
        state = {"services": [self.service(), self.service(name="web", port=5000, allow=[])], "firewall": []}
        self.assertEqual(store.firewall.sync(state), [])
        self.assertEqual(self.rules(), ["ufw allow 5000/tcp", "ufw allow from 203.0.113.7 to any port 15432 proto tcp"])
        state["services"] = [self.service(protocol="both", allow=["10.0.0.0/8"])]
        store.firewall.sync(state)
        self.assertEqual(self.rules(), ["ufw allow 5000/tcp", "ufw allow from 10.0.0.0/8 to any port 15432 proto tcp", "ufw allow from 10.0.0.0/8 to any port 15432 proto udp"])
        state["services"] = [self.service(enabled=False)]
        store.firewall.sync(state)
        # The rule for 5000 was there before portslash.
        self.assertEqual((self.rules(), state["firewall"]), (["ufw allow 5000/tcp"], []))

    def test_off_and_broken(self):
        (FOLDER / "ufw.conf").write_text("ENABLED=no\n")
        state = {"services": [self.service()], "firewall": []}
        self.assertEqual((store.firewall.sync(state), store.firewall.kind()), ([], "none"))
        self.assertFalse((FOLDER / "rules").exists())
        (FOLDER / "ufw.conf").write_text("ENABLED=yes\n")
        (FOLDER / "ufw.py").write_text("import sys; sys.exit('no iptables')")
        self.assertIn("could not be changed", store.firewall.sync(state)[0])

    def test_low_ports_without_root(self):
        os.environ["PORTSLASH_LOWEST_PORT"] = "1024"
        self.addCleanup(os.environ.__setitem__, "PORTSLASH_LOWEST_PORT", "1")
        with self.assertRaises(Problem) as caught:
            store.streams.add({**store.routes.START, "services": []}, {"name": "dns", "port": 53, "servers": ["192.0.2.1:53"], "anyone": True})
        self.assertIn("port 1024 or higher", str(caught.exception))


def echo(kind: int) -> int:
    """A server that says back what it got, over TCP or UDP."""
    server = socket.socket(socket.AF_INET, kind)
    server.bind(("127.0.0.1", 0))

    def answer():
        while True:
            if kind == socket.SOCK_DGRAM:
                data, sender = server.recvfrom(100)
                server.sendto(data, sender)
            else:
                connection = server.accept()[0]
                with connection:
                    connection.sendall(connection.recv(100))

    if kind == socket.SOCK_STREAM:
        server.listen()
    threading.Thread(target=answer, daemon=True).start()
    return server.getsockname()[1]


@unittest.skipUnless(NGINX and STREAM_MODULE, "Nginx has no stream module here (apt install libnginx-mod-stream)")
class StreamTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        (FOLDER / "state").mkdir(parents=True, exist_ok=True)
        paths = "".join(f"{kind}_temp_path {FOLDER}/tmp-{kind};" for kind in ("client_body", "proxy", "fastcgi", "uwsgi", "scgi"))
        (FOLDER / "nginx.conf").write_text(
            f"load_module {STREAM_MODULE}; pid {FOLDER}/pid; error_log {FOLDER}/error.log; events {{}} include {FOLDER}/stream.con[f]; "
            f"http {{ access_log off; {paths} include {FOLDER}/portslash.conf*; }}"
        )
        (FOLDER / "stream-include").touch()
        (FOLDER / "portslash.conf").write_text(f"server {{ listen 127.0.0.1:{free_port()}; }}")
        (FOLDER / "stream.conf").unlink(missing_ok=True)
        subprocess.run([*RUN.split()], check=True, capture_output=True)
        store.handle({"action": "settings", "tunnel_port": free_port(), "dashboard_port": free_port()})

    @classmethod
    def tearDownClass(cls):
        subprocess.run([*RUN.split(), "-s", "stop"], capture_output=True)
        shutil.rmtree(FOLDER, ignore_errors=True)

    def ask(self, port: int, kind: int) -> bytes:
        with socket.socket(socket.AF_INET, kind) as visitor:
            visitor.settimeout(3)
            visitor.connect(("127.0.0.1", port))
            visitor.sendall(b"hello")
            try:
                return visitor.recv(100)
            except (ConnectionError, TimeoutError):
                return b""

    def test_tcp_udp_and_who_can_connect(self):
        port = free_port()
        servers = [f"127.0.0.1:{echo(socket.SOCK_STREAM)}", f"127.0.0.1:{free_port()}"]
        store.handle({"action": "service-add", "name": "db", "port": port, "servers": servers, "allow": ["127.0.0.1"]})
        time.sleep(0.5)
        # The second server is not there: the first takes over.
        self.assertEqual([self.ask(port, socket.SOCK_STREAM) for _ in range(4)], [b"hello"] * 4)
        self.assertEqual(store.handle({"action": "status"})["services"]["db"], [True, False])
        store.handle({"action": "service-edit", "name": "db", "allow": ["203.0.113.1"]})
        time.sleep(0.5)
        self.assertEqual(self.ask(port, socket.SOCK_STREAM), b"")
        udp = free_port()
        store.handle({"action": "service-add", "name": "dns", "port": udp, "protocol": "udp", "servers": [f"127.0.0.1:{echo(socket.SOCK_DGRAM)}"], "anyone": True})
        time.sleep(0.5)
        self.assertEqual(self.ask(udp, socket.SOCK_DGRAM), b"hello")
        self.assertNotIn("dns", store.handle({"action": "status"})["services"])
        backup = store.handle({"action": "export"})["file"]
        # Over the services that are there, whose ports Nginx holds.
        store.handle({"action": "import", "file": backup})
        for name in ("db", "dns"):
            store.handle({"action": "service-remove", "name": name})
        time.sleep(0.5)
        store.handle({"action": "import", "file": backup})
        self.assertEqual([each["name"] for each in store.handle({"action": "list"})["services"]], ["db", "dns"])


if __name__ == "__main__":
    unittest.main()
