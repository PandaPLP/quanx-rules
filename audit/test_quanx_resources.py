import unittest
from quanx_resources import safe_url, profile_resources, parse_content, compare, scan

ROOT = "https://raw.githubusercontent.com/example/project/main/"
CONF = """[general]
resource_parser_url = https://raw.githubusercontent.com/example/project/main/parser.js
[filter_remote]
https://raw.githubusercontent.com/example/project/main/ad.list, tag=ads, enabled=true
https://raw.githubusercontent.com/example/project/main/old.list, enabled=false
[server_remote]
https://private.invalid/secret
[rewrite_remote]
https://raw.githubusercontent.com/example/project/main/rew.conf, tag=rewrite
"""


class AuditTests(unittest.TestCase):
    def test_profile(self):
        rows = profile_resources(CONF)
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows[ROOT + "parser.js"]["kind"], "script")
        self.assertNotIn(ROOT + "old.list", rows)
        self.assertNotIn("https://private.invalid/secret", rows)

    def test_reject_secret_urls(self):
        for url in ("http://github.com/x", "https://user:password@github.com/x",
                    ROOT + "a?token=secret", "https://localhost/x", "https://github.com.evil/x"):
            self.assertFalse(safe_url(url))

    def test_html_and_empty(self):
        for data in (b"<html>homepage</html>", b"", b"not a rule"):
            with self.assertRaises(ValueError):
                parse_content(data, "filter")

    def test_count(self):
        data = b"# test\nDOMAIN,a.example,reject\nIP-CIDR,1.2.3.4/32,reject\n"
        self.assertEqual(parse_content(data, "filter")["rules"], 2)

    def test_host_and_script(self):
        value = f"hostname = *.example.com, -safe.example.com\n^https?:x url script-response-body {ROOT}x.js"
        snap = parse_content(value.encode(), "rewrite")
        self.assertEqual(snap["hosts"], ["*.example.com", "-safe.example.com"])
        self.assertEqual(snap["script_refs"], [ROOT + "x.js"])

    def test_change_detection(self):
        a = parse_content(b"hostname = a.example, -safe.example\n^x url reject", "rewrite")
        b = parse_content(b"hostname = a.example, *.b.example\n^x url reject", "rewrite")
        self.assertEqual(len(compare(a, b, "rewrite")), 2)
        self.assertEqual(compare(a, a, "rewrite"), [])
        self.assertEqual(compare(None, b, "rewrite"), [])

    def test_script_hash(self):
        a = parse_content(b"function a(){}", "script")
        b = parse_content(b"function b(){}", "script")
        self.assertIn("script content changed", compare(a, b, "script")[0])

    def test_count_threshold(self):
        a = parse_content(b"DOMAIN,x,reject\n" * 100, "filter")
        b = parse_content(b"DOMAIN,x,reject\n" * 130, "filter")
        self.assertIn("100 -> 130", compare(a, b, "filter")[0])

    def test_failure_keeps_last_good(self):
        resources = {ROOT + "ad.list": {"kind": "filter", "tag": "ad"}}
        good = parse_content(b"DOMAIN,x,reject", "filter")
        def broken(url, kind):
            raise ValueError("HTTP 404")
        rows = scan(resources, {"resources": {ROOT + "ad.list": {"last_good": good}}}, broken)
        entry = rows[ROOT + "ad.list"]
        self.assertEqual(entry["last_good"], good)
        self.assertTrue(entry["new_error"])
        again = scan(resources, {"resources": rows}, broken)
        self.assertFalse(again[ROOT + "ad.list"]["new_error"])
        recovered = scan(resources, {"resources": rows}, lambda *args: good)
        self.assertTrue(recovered[ROOT + "ad.list"]["recovered"])

    def test_dependency_dedup(self):
        a = parse_content(f"^x url script-response-body {ROOT}x.js".encode(), "rewrite")
        b = parse_content(b"function test(){}", "script")
        def downloaded(url, kind):
            return a if kind == "rewrite" else b
        rows = scan({ROOT + "a.conf": {"kind": "rewrite"}, ROOT + "b.conf": {"kind": "rewrite"}}, {}, downloaded)
        self.assertEqual(len(rows), 3)


if __name__ == "__main__":
    unittest.main()
