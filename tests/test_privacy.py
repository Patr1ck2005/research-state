from io import BytesIO
import unittest
from unittest.mock import patch

from PIL import Image, PngImagePlugin

from tools import privacy_scan as privacy


class TestPrivacy(unittest.TestCase):
    def test_generic_rules(self):
        samples = {
            "drive": ["Z" + ":/private", "Q" + ":\\private"],
            "home": ["/" + "Users/" + "someone"],
            "email": ["test" + "@" + "example.org"],
            "local": ["station." + "local"],
            "endpoint": ["192.0.2.5" + ":8010", "[::" + "1]:3000"],
            "hex": ["fa09" * 10],
        }
        for rule, words in samples.items():
            for word in words:
                with self.subTest(word=word):
                    self.assertIn((2, rule, word if rule != "local" else "."+"local"),
                                  list(privacy.hits("first\n" + word)))

    def test_no_false_flags(self):
        self.assertEqual(list(privacy.hits("https://example.org/p #005a7c .localeCompare 2026-12-16T09:30:00")), [])

    def test_allow_is_local_to_occurrence(self):
        deny = privacy.patterns(["eXample", "虚构禁词", "a+b"])
        allow = privacy.patterns(["example.org"])
        self.assertEqual(list(privacy.hits("example.org 虚构禁词 a+b\nEXAMPLE", deny, allow)),
                         [(1, "deny", "虚构禁词"), (1, "deny", "a+b"), (2, "deny", "EXAMPLE")])

    def test_png_metadata_in_memory(self):
        stream = BytesIO()
        info = PngImagePlugin.PngInfo()
        info.add_itxt("Note", "虚构禁词", zip=True)
        info.add_text("Title", "3f9a" * 10, zip=True)
        Image.new("RGB", (1, 1)).save(stream, "PNG", pnginfo=info)
        with Image.open(stream) as image:
            lines = "\n".join(privacy.metadata(image))
        flags = list(privacy.hits(lines, privacy.patterns(["虚构禁词"])))
        self.assertEqual({r[1] for r in flags}, {"hex", "deny"})

    def test_exit_code(self):
        finding = ("demo.json", 4, "deny", "虚构禁词")
        with patch("sys.argv", ["privacy_scan.py"]), patch.object(privacy, "scan", return_value=[finding]), \
             patch("builtins.print") as report:
            self.assertEqual(privacy.main(), 1)
            report.assert_called_once_with("demo.json:4 [deny] 虚构禁词")
