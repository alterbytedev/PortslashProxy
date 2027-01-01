"""Apps with an address of their own, with a real Nginx. No root: `python3 test_apps.py`."""

import base64
import json
import os
import socket
import subprocess
import time
import unittest

# Asks the Nginx of the test for every name, whatever DNS says. Before anything opens an address.
os.environ["PORTSLASH_APPS_URL"] = "http://{host}"

import test_proxy
from test_proxy import FOLDER, HERE, NGINX, SIGNED_IN, free_port, serve

import address
import nginx
import store
from problem import Problem

APP_SIGNED_IN = "__Host-portslash.app=good"
SHOP = "shop.example.com"


class Dashboard(test_proxy.Dashboard):
    def do_GET(self):
        if not self.path.startswith("/portslash/api/app/"):
            return super().do_GET()
        if self.path != "/portslash/api/app/gate":
            return self.reply(200, json.dumps({"asked": self.path, "host": self.headers["Host"], "cookie": self.headers.get("Cookie")}).encode())
        if self.headers.get("RSC"):
            return self.reply(307, Location=self.path)  # as Next.js does
        if APP_SIGNED_IN in self.headers.get("Cookie", "") and self.headers["Host"] == SHOP:
            if "ann@example.com" not in (self.headers.get("X-Portslash-Only") or "ann@example.com"):
                return self.reply(403, X_Portslash_User="ann@example.com")
            return self.reply(204, X_Portslash_User="ann@example.com")
        return self.reply(401)


class App(test_proxy.App):
    def do_GET(self):
        if self.path == "/move-backend":
            return self.reply(302, Location=f"http://localhost:{self.server.server_port}/login")
        super().do_GET()

    do_POST = do_GET


@unittest.skipUnless(NGINX, "Nginx is not installed")
class AppsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        test_proxy.ProxyTest.setUpClass.__func__(cls)
        cls.dashboard, cls.app = serve(Dashboard), serve(App)
        cls.backend = f"localhost:{cls.app.server_port}"
        os.environ["http_proxy"] = f"http://127.0.0.1:{cls.port}"
        store.handle({"action": "settings", "dashboard_port": cls.dashboard.server_port})
        store.handle({"action": "address", "kind": "tunnel", "address": "host.example.net"})

    tearDownClass = classmethod(lambda cls: test_proxy.ProxyTest.tearDownClass())
    do, get, refused = test_proxy.ProxyTest.do, test_proxy.ProxyTest.get, test_proxy.ProxyTest.refused

    def setUp(self):
        store.handle({"action": "apps", "kind": "tunnel", "domain": "example.com"})

    def tearDown(self):
        for route in store.handle({"action": "list"})["routes"]:
            store.handle({"action": "remove", "name": route["name"]})

    def add(self, name: str = "shop", **request) -> dict:
        return self.do("add", **{"name": name, "backend": self.backend, "access": "public", "own_address": True, **request})

    def test_app_is_on_the_root(self):
        self.assertEqual(self.add()["warnings"], [])
        _, _, seen = self.get("/_next/a%2Fb.js?q=1", Host=SHOP)
        self.assertEqual((seen["path"], seen["headers"]["host"]), ("/_next/a%2Fb.js?q=1", SHOP))
        self.assertNotIn("x-forwarded-prefix", seen["headers"])
        self.assertEqual(self.get("/cookie", Host=SHOP)[1]["Set-Cookie"], "a=1; Path=/")
        for path in ("move", "move-backend"):
            self.assertEqual(self.get(f"/{path}", Host=SHOP)[1]["Location"], "/login", path)
        self.assertEqual(self.get("/a", "POST", "x=1", Host=SHOP)[2]["method"], "POST")
        self.assertEqual(self.get("/shop/", Host="host.example.net")[0], 404)

    def test_no_app_and_no_dashboard_on_other_names(self):
        self.add()
        for host in ("other.example.com", "a.shop.example.com"):
            for path in ("/", "/portslash", "/portslash/dashboard"):
                self.assertEqual(self.get(path, Host=host)[0], 404, host + path)
        self.assertEqual(self.get("/portslash/x", Host=SHOP)[2]["path"], "/portslash/x")
        self.assertEqual(self.get("/portslash/x", Host="host.example.net")[2]["dashboard"], "/portslash/x")
        # The dashboard can be below the same domain.
        self.do("address", kind="tunnel", address="dash.example.com", sure=True)
        try:
            self.assertEqual(self.get("/portslash/x", Host="dash.example.com")[2]["dashboard"], "/portslash/x")
            self.refused("address of the dashboard", "add", name="dash", backend=self.backend, own_address=True)
            self.refused("has the address", "address", kind="tunnel", address=SHOP, sure=True)
        finally:
            self.do("address", kind="tunnel", address="host.example.net", sure=True)

    def test_login(self):
        self.add(access="login")
        status, headers, _ = self.get("/a?q=1", Host=SHOP, Accept="text/html")
        self.assertEqual((status, headers["Location"]), (302, "/.portslash/start/a?q=1"))
        told = self.get("/.portslash/start/a?q=1", Host=SHOP, Cookie="__Host-portslash.state=x")[2]
        self.assertEqual(told, {"asked": "/portslash/api/app/start/a?q=1", "host": SHOP, "cookie": "__Host-portslash.state=x"})
        # The sign-in of the dashboard, or a name made up by the visitor, does not count.
        for cookie in ("", SIGNED_IN, "portslash.app=bad"):
            self.assertEqual(self.get("/a", Host=SHOP, Cookie=cookie, X_Portslash_User="boss@example.com")[0], 401, cookie)
        for path in ("/.portslash/gate", "//.portslash/gate", "/x/../.portslash/gate"):
            self.assertEqual(self.get(path, Host=SHOP, Cookie=APP_SIGNED_IN)[0], 404, path)
        _, _, seen = self.get("/a", Host=SHOP, Cookie=f"a=1; {APP_SIGNED_IN}", X_Portslash_User="boss@example.com")
        self.assertEqual((seen["headers"]["x-portslash-user"], seen["headers"]["cookie"].rstrip("; ")), ("ann@example.com", "a=1"))
        self.assertEqual(self.get("/own-401", Host=SHOP, Cookie=APP_SIGNED_IN)[2], "mine")
        self.assertEqual(self.get("/a", Host=SHOP, Cookie=APP_SIGNED_IN, RSC="1")[2]["headers"]["rsc"], "1")

    def test_extra_headers_keep_the_protection(self):
        self.add(access="login", headers=[{"name": "X-Api-Key", "value": "k1"}])
        self.assertEqual(self.get("/a", Host=SHOP, X_Portslash_User="boss@example.com")[0], 401)
        seen = self.get("/a", Host=SHOP, Cookie=f"a=1; {APP_SIGNED_IN}", X_Portslash_User="boss@example.com")[2]["headers"]
        self.assertEqual((seen["x-api-key"], seen["x-portslash-user"], seen["cookie"].rstrip("; "), seen["host"]), ("k1", "ann@example.com", "a=1", SHOP))

    def test_only_some_people(self):
        self.add(access="login", people=["bob@example.com"])
        status, _, text = self.get("/a", Host=SHOP, Cookie=APP_SIGNED_IN, X_Portslash_Only="ann@example.com")
        self.assertEqual(status, 403)
        self.assertIn("signed in as ann@example.com", text)
        self.assertEqual(self.get("/a", Host=SHOP, Accept="text/html")[0], 302)
        self.do("edit", name="shop", people=["ann@example.com"])
        self.assertEqual(self.get("/a", Host=SHOP, Cookie=APP_SIGNED_IN)[0], 200)

    def test_public_app_gets_no_name_and_no_cookie_of_ours(self):
        self.add()
        for more in ({}, {"Connection": "Upgrade", "Upgrade": "websocket"}):
            _, _, seen = self.get("/", Host=SHOP, Cookie=f"a=1; {APP_SIGNED_IN}; {SIGNED_IN}", X_Portslash_User="boss@example.com", **more)
            self.assertEqual(seen["headers"]["cookie"].rstrip("; "), "a=1")
            self.assertNotIn("x-portslash-user", seen["headers"])

    def test_websocket_needs_the_sign_in(self):
        listener = socket.create_server(("127.0.0.1", 0))
        self.add(access="login", backend=str(listener.getsockname()[1]))

        def shake(cookie: str) -> socket.socket:
            line = socket.create_connection(("127.0.0.1", self.port), timeout=5)
            line.sendall(f"GET /ws HTTP/1.1\r\nHost: {SHOP}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nCookie: {cookie}\r\n\r\n".encode())
            return line

        with shake("a=1") as line:
            self.assertIn(b"401", line.recv(1000))
        with listener, shake(APP_SIGNED_IN) as line:
            app = listener.accept()[0]
            self.assertIn(b"websocket", app.recv(4000))
            app.sendall(b"HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\nhello")
            told = b""
            while b"hello" not in told:
                told += line.recv(1000)
            line.sendall(b"back")
            self.assertEqual(app.recv(100), b"back")
            app.close()

    def test_visitor_cannot_choose_an_address(self):
        self.add()
        seen = self.get("/", Host=SHOP, X_Forwarded_For="6.6.6.6, 203.0.113.9")[2]["headers"]
        self.assertEqual((seen["x-forwarded-for"], seen["x-real-ip"]), ("203.0.113.9", "203.0.113.9"))
        self.assertEqual(self.get("/a?b=1", Host=SHOP, X_Forwarded_Proto="http")[1]["Location"], f"https://{SHOP}/a?b=1")

    def test_password_and_dashboard_down(self):
        self.add(access="password", password={"user": "guest", "password": "long enough"})
        self.add("inside", access="login")
        key = "Basic " + base64.b64encode(b"guest:long enough").decode()
        self.assertEqual(self.get("/", Host=SHOP)[0], 401)
        self.assertNotIn("authorization", self.get("/", Host=SHOP, Authorization=key)[2]["headers"])
        self.do("settings", dashboard_port=free_port())
        try:
            self.assertEqual(self.get("/", Host="inside.example.com", Cookie=APP_SIGNED_IN)[0], 503)
            self.assertEqual(self.get("/", Host=SHOP, Authorization=key)[0], 200)
        finally:
            self.do("settings", dashboard_port=self.dashboard.server_port)

    def test_rename_off_and_another_place(self):
        self.add(expires_in=60)
        self.do("rename", name="shop", new_name="store")
        status, headers, _ = self.get("/a%2Fb?q=1", Host=SHOP)
        self.assertEqual((status, headers["Location"]), (307, "https://store.example.com/a%2Fb?q=1"))
        state = store.load()
        state["routes"][0]["expires_at"] = int(time.time()) - 1
        store.STATE.write_text(json.dumps(state))
        self.do("tick")
        self.assertEqual(self.get("/", Host="store.example.com")[0], 404)
        self.do("edit", name="store", enabled=True, own_address=False)
        self.assertEqual(self.get("/", Host="store.example.com")[0], 404)
        self.assertEqual(self.get("/", Host=SHOP)[0], 404)
        self.assertEqual(self.get("/store/a")[2]["path"], "/a")
        self.do("edit", name="store", own_address=True)
        self.assertEqual(self.get("/store/a")[0], 404)
        self.assertEqual(self.get("/a", Host="store.example.com")[2]["path"], "/a")

    def test_domain(self):
        for domain in ("localhost", "a b.com", "example.com;", "example.com/x", "-a.com", "a\n.com", "x" * 250 + ".com"):
            with self.subTest(domain), self.assertRaises(Problem):
                store.handle({"action": "apps", "kind": "tunnel", "domain": domain})
        self.refused("port 443", "apps", kind="direct", domain="example.com")
        self.assertTrue(store.handle({"action": "test-apps"})["works"])
        self.assertNotIn("mark", store.handle({"action": "list"})["apps"])
        for name in ("/", "a-"):
            self.refused("needs a name", "add", name=name, backend=self.backend, own_address=True)
        self.add()
        self.refused("shop", "apps", kind="tunnel", domain="example.org")
        self.refused("shop", "apps", domain=None)
        self.do("remove", name="shop")
        self.do("apps", domain=None)
        self.assertEqual(self.get("/portslash/x", Host=SHOP)[2]["dashboard"], "/portslash/x")
        self.refused("domain for apps first", "add", name="shop", backend=self.backend, own_address=True)

    def test_says_when_a_name_leads_elsewhere(self):
        there = address.leads_here
        address.leads_here = lambda *_: False
        try:
            self.assertIn("does not lead to this server", self.add()["warnings"][0])
        finally:
            address.leads_here = there

    def test_backup(self):
        self.add()
        self.add("path", own_address=False)
        file = json.loads(json.dumps(store.handle({"action": "export"})["file"]))
        self.do("remove", name="shop")
        self.do("import", file=file)
        self.assertEqual(self.get("/a", Host=SHOP)[2]["path"], "/a")
        self.assertEqual(store.handle({"action": "export"})["file"], file)

    def test_older_file(self):
        self.add(own_address=False)
        state = json.loads(store.STATE.read_text())
        del state["apps"], state["routes"][0]["own_address"]
        store.STATE.write_text(json.dumps(state))
        self.do("settings")
        self.assertEqual(self.get("/shop/a")[2]["path"], "/a")

    def test_certificate_for_each_app_or_nothing_changes(self):
        """The settings only: ports 80 and 443 are not for a test."""
        state = store.load()
        state["apps"] = {"kind": "direct", "domain": "example.com", "mark": "m"}
        state["routes"] = [{**store.routes.ROUTE_START, "name": "shop", "own_address": True}]
        certbot, look = FOLDER / "certbot", address.check_name
        address.check_name = lambda _: None
        try:
            certbot.write_text("#!/bin/sh\necho '  Detail: no route' >&2; exit 1\n")
            certbot.chmod(0o755)
            with self.assertRaisesRegex(Problem, "no route"):
                store.ask_app_certificates(state)
            certbot.write_text(f"#!/bin/sh\nmkdir -p {FOLDER}/live/{SHOP} && touch {FOLDER}/live/{SHOP}/fullchain.pem\n")
            store.ask_app_certificates(state)
        finally:
            address.check_name = look
        route = self.add()["route"]
        text = nginx.write_config({**state, "routes": [{**route, "password": None}]}, FOLDER)
        self.assertIn(f"ssl_certificate {FOLDER}/live/{SHOP}/fullchain.pem;", text)
        self.assertIn("server_name *.example.com;", text)
        self.assertIn("return 301 https://$host$request_uri;", text)

    def test_terminal(self):
        def run(*words: str) -> str:
            done = subprocess.run([str(HERE / "portslash"), *words], capture_output=True, text=True)
            return done.stdout + done.stderr

        self.assertIn(f"Done: https://{SHOP}/", run("add", "shop", self.backend, "--public", "--own-address"))
        self.assertIn(f"https://{SHOP}/", run("list"))
        self.assertIn("leads here", run("apps-domain"))
        self.assertIn("Not done", run("apps-domain", "--remove"))
        self.assertIn("Done: /shop", run("edit", "shop", "--below-path"))


if __name__ == "__main__":
    unittest.main()
