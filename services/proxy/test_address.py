"""The address of the server, backups and the key of the wizard, with a real Nginx. No root: `python3 test_address.py`."""

import base64
import http.client
import json
import ssl
import time
import unittest

import test_proxy
from test_proxy import FOLDER, NGINX, free_port

import address
import nginx
import store
from problem import Problem


@unittest.skipUnless(NGINX, "Nginx is not installed")
class AddressTest(unittest.TestCase):
    """How people reach the server changes, the routes do not."""

    @classmethod
    def setUpClass(cls):
        test_proxy.ProxyTest.setUpClass.__func__(cls)
        cls.https = free_port()
        store.handle({"action": "settings", "https_port": cls.https})
        store.handle({"action": "add", "name": "open", "backend": cls.backend, "access": "public"})
        store.handle({"action": "add", "name": "closed", "backend": cls.backend, "access": "login"})
        (FOLDER / "dashboard.env").write_text("A='1'\nAPP_URL='https://old'\nB='2'\n")
        store.handle({"action": "address", "kind": "ip", "address": "127.0.0.1"})

    @classmethod
    def tearDownClass(cls):
        test_proxy.ProxyTest.tearDownClass()

    def fetch(self, path, **headers):
        time.sleep(0.25)  # Nginx starts its new workers in the background.
        connection = http.client.HTTPSConnection("127.0.0.1", self.https, context=ssl._create_unverified_context(), timeout=10)
        connection.request("GET", path, headers={name.replace("_", "-"): value for name, value in headers.items()})
        answer = connection.getresponse()
        body = answer.read()
        connection.close()
        return answer.status, body

    def expire(self):
        state = store.load()
        state["pending"]["until"] = 0
        store.STATE.write_text(json.dumps(state))
        store.handle({"action": "tick"})

    def test_direct_visitors_cannot_choose_their_address(self):
        status, body = self.fetch("/open/a", X_Forwarded_For="6.6.6.6", X_Forwarded_Proto="http", X_Real_IP="6.6.6.6")
        headers = json.loads(body)["headers"]
        self.assertEqual((status, headers["x-forwarded-for"], headers["x-real-ip"], headers["x-forwarded-proto"]), (200, "127.0.0.1", "127.0.0.1", "https"))

    def test_the_first_address_needs_no_confirmation_and_reaches_the_dashboard(self):
        self.assertIsNone(store.handle({"action": "list"})["pending_until"])
        text = (FOLDER / "dashboard.env").read_text()
        self.assertIn(f"APP_URL='https://127.0.0.1:{self.https}'", text)
        self.assertIn("A='1'", text)
        self.assertNotIn("old", text)
        self.assertTrue((FOLDER / "restarted").exists())

    def test_goes_back_when_nobody_opens_the_new_address(self):
        before = store.load()["address"]
        first = store.handle({"action": "address", "kind": "tunnel", "address": "https://one.example.com/"})
        self.assertEqual(first["url"], "https://one.example.com")
        store.handle({"action": "address", "kind": "tunnel", "address": "two.example.com:10000"})
        self.assertFalse(store.handle({"action": "confirm-address", "token": first["token"]})["confirmed"])
        self.assertEqual(self.fetch("/closed/")[0], 401)
        self.expire()
        self.assertEqual(store.load()["address"], before)
        self.assertIn(before["url"], (FOLDER / "dashboard.env").read_text())

    def test_stays_after_it_was_opened(self):
        before = store.load()
        token = store.handle({"action": "address", "kind": "tunnel", "address": "good.example.com"})["token"]
        self.assertNotIn(token, store.STATE.read_text())
        self.assertFalse(store.handle({"action": "confirm-address", "token": "guess"})["confirmed"])
        self.assertTrue(store.handle({"action": "confirm-address", "token": token})["confirmed"])
        store.handle({"action": "tick"})
        self.assertEqual(store.load()["address"]["url"], "https://good.example.com")
        self.assertEqual(store.load()["routes"], before["routes"])
        store.handle({"action": "address", "kind": "ip", "address": "127.0.0.1", "sure": True})

    def test_refuses_what_is_no_address(self):
        wrong = [("domain", "a.example.com; evil"), ("domain", "localhost"), ("tunnel", "http://a.example.com"), ("tunnel", "a.example.com/path"), ("ip", "example.com"), ("ip", ""), ("else", "a.example.com")]
        for kind, value in wrong:
            with self.subTest(value), self.assertRaises(Problem):
                store.handle({"action": "address", "kind": kind, "address": value})

    def test_a_domain_gets_a_certificate_or_nothing_changes(self):
        before, config = store.load(), store.CONFIG.read_text()
        certbot = FOLDER / "certbot"
        certbot.write_text("#!/bin/sh\necho '  Detail: DNS problem' >&2; exit 1\n")
        certbot.chmod(0o755)
        plain, address.check_name = nginx.write_plain_http, lambda _: None
        port = free_port()
        nginx.write_plain_http = lambda domain: plain(domain).replace("listen 80;", f"listen 127.0.0.1:{port};").replace("listen [::]:80;", "")
        try:
            with self.assertRaisesRegex(Problem, "DNS problem"):
                store.handle({"action": "address", "kind": "domain", "address": f"apps.example.com:{self.https}"})
            self.assertEqual((store.load(), store.CONFIG.read_text()), (before, config))
            live = FOLDER / "live/apps.example.com"
            certbot.write_text(f"#!/bin/sh\nmkdir -p {live} && cp {FOLDER}/state/tls/cert.pem {live}/fullchain.pem && cp {FOLDER}/state/tls/key.pem {live}/privkey.pem\n")
            token = store.handle({"action": "address", "kind": "domain", "address": f"apps.example.com:{self.https}"})["token"]
            self.assertTrue(token)
            self.assertIn(str(live), store.CONFIG.read_text())
            self.assertEqual(self.fetch("/open/")[0], 200)
            self.expire()
            self.assertEqual(store.load()["address"], before["address"])
        finally:
            nginx.write_plain_http = plain

    def test_backup_goes_out_and_comes_back(self):
        store.handle({"action": "add", "name": "secret", "backend": self.backend, "access": "password", "password": {"user": "ann", "password": "long enough"}})
        store.handle({"action": "rename", "name": "secret", "new_name": "hidden"})
        file = store.handle({"action": "export"})["file"]
        for name in ("hidden", "open"):
            store.handle({"action": "remove", "name": name})
        store.handle({"action": "import", "file": json.loads(json.dumps(file))})
        self.assertEqual(store.handle({"action": "export"})["file"], file)
        key = base64.b64encode(b"ann:long enough").decode()
        self.assertEqual((self.fetch("/hidden/")[0], self.fetch("/hidden/", Authorization=f"Basic {key}")[0]), (401, 200))
        before = store.load()
        broken = {**file, "routes": [*file["routes"], {"name": "x", "backend": "localhost:1", "access": "password", "password": {"user": "a", "hash": "x\nroot"}}]}
        for wrong in (broken, {"portslash": 1, "routes": [{"name": "../x", "backend": "1"}]}, {}, None, []):
            with self.subTest(str(wrong)[-60:]), self.assertRaises(Problem):
                store.handle({"action": "import", "file": wrong})
        self.assertEqual(store.load(), before)
        store.handle({"action": "remove", "name": "hidden"})

    def test_the_wizard_opens_with_its_key_until_it_is_done(self):
        token = store.handle({"action": "setup-open"})["token"]
        opens = lambda key: store.handle({"action": "setup-check", "token": key})["open"]  # noqa: E731
        self.assertEqual([opens(token), opens("guess"), opens(None)], [True, False, False])
        newer = store.handle({"action": "setup-open"})["token"]
        self.assertEqual([opens(token), opens(newer)], [False, True])
        store.handle({"action": "setup-close"})
        self.assertFalse(opens(newer))


if __name__ == "__main__":
    unittest.main()
