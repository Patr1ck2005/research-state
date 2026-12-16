from collections import Counter
from datetime import datetime, timedelta
import json
import math
import unittest

from PIL import Image
import yaml

from tools import build_demo as demo
from tools.ledger import TIERS, UNKNOWN


COMMON = set("id name title kind type stage depth count active author updated editable domains "
             "categories needsReview links summary facts source".split())
TOPIC = set("paradigm paradigm_suggestion author_roles revision author_editable".split())
SUGGESTIONS = {"stage_suggestion", "collaboration_depth_suggestion"}
SIGNALS = set("claude codex gemini agent git file controller score radius".split())


class TestDemo(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.state = demo.build()
        cls.p = cls.state["panorama"]
        cls.s = cls.p["semantic"]
        cls.nodes = {node["id"]: node for node in cls.p["nodes"]}
        cls.topics = {k: n for k,n in cls.nodes.items() if n["kind"] == "topic"}

    def test_static_envelope(self):
        self.assertEqual(set(self.state), {"version", "mode", "generated_at", "panorama", "layout"})
        self.assertEqual(self.state["mode"], "static")
        self.assertEqual(self.p["captured_at"], self.state["generated_at"])
        self.assertEqual(set(self.p), set("captured_at categories role_deck nodes edges semantic".split()))
        self.assertEqual(set(self.state["layout"]), set("version positions tags groups views lens basins "
                                                      "tracks closed_annotations layers revision".split()))
        self.assertEqual(self.state["layout"]["lens"], "terrain")
        self.assertEqual(self.state["layout"]["positions"], {})
        self.assertEqual(len(self.p["categories"]), 6)
        for category in self.p["categories"]:
            self.assertEqual(set(category), set("id name hue neutral color nightColor style".split()))
            self.assertEqual(set(category["style"]), set("ink wash at mobile width height tilt".split()))
        for role in self.p["role_deck"]:
            self.assertEqual(set(role), {"name", "symbol", "color"})

    def test_nodes_and_edges(self):
        self.assertEqual(len(self.nodes), len(self.p["nodes"]))
        self.assertEqual(Counter(n["kind"] for n in self.nodes.values()),
                         dict(topic=42, group=6, category=6, person=24, team=2, institution=10))
        for n in self.nodes.values():
            required = COMMON | TOPIC if n["kind"] == "topic" else COMMON
            self.assertTrue(required <= n.keys(), n["id"])
            self.assertFalse(n.keys()-required-(SUGGESTIONS if n["kind"] == "topic" else set()))
            self.assertFalse(n["editable"])
            self.assertTrue(n["facts"])
            self.assertTrue((demo.ROOT / n["source"]).is_file())
        relations = set()
        for edge in self.p["edges"]:
            self.assertEqual(set(edge), {"a","b","relation","depth","evidence"})
            proof = edge["evidence"]
            self.assertTrue((demo.ROOT/proof["path"]).is_file())
            self.assertEqual(proof["url"], f"{proof['path']}#L{proof['line']}")
            self.assertIn(edge["a"], self.nodes)
            self.assertIn(edge["b"], self.nodes)
            self.assertNotEqual(edge["a"], edge["b"])
            relations.add(edge["relation"])
            self.assertIn(edge["depth"], [UNKNOWN, "深度合作", "一般", "指导"])
        self.assertEqual(relations, set("关联 单位 合作 团队 大类 想法来源 既有实验 组内课题".split()))
        self.assertEqual({e["b"] for e in self.p["edges"] if e["relation"] == "组内课题"}, self.topics.keys())

    def test_distribution_and_approval(self):
        topics = list(self.topics.values())
        stages = Counter(n["stage"] for n in topics)
        self.assertEqual(set(stages), set(demo.load("lab.yaml")["stages"]))
        self.assertGreaterEqual(stages[UNKNOWN], 9)
        self.assertGreaterEqual(sum(n["author"] is True for n in topics), 5)
        self.assertGreaterEqual(sum(bool(n["paradigm_suggestion"] or n.get("stage_suggestion")) for n in topics), 7)
        for n in topics:
            if n["stage"] == UNKNOWN:
                self.assertTrue(n["needsReview"])
                self.assertEqual(self.s["_stages"][n["id"]], [])
            if n.get("stage_suggestion"):
                self.assertEqual(n["stage"], UNKNOWN)
            if n["paradigm_suggestion"]:
                self.assertEqual(n["paradigm"], [])
                self.assertTrue(n["needsReview"])
                self.assertEqual(set(n["paradigm_suggestion"]), set("value confidence basis line evidence snapshot".split()))
            if n.get("collaboration_depth_suggestion"):
                for key in n["collaboration_depth_suggestion"]:
                    link = next(e for e in self.p["edges"] if e["a"] == n["id"] and e["b"] == key)
                    self.assertEqual(link["depth"], UNKNOWN)
            for move in self.s["_stages"][n["id"]]:
                self.assertEqual(set(move), {"date","from","to"})
                self.assertNotEqual(move["from"], move["to"])
                self.assertGreater(move["date"], 10**12)

    def test_facts_and_inputs(self):
        seen = set()
        for n in self.nodes.values():
            if n["kind"] in {"topic","group"}:
                _, header, body = (demo.ROOT/n["source"]).read_text(encoding="utf-8").split("---", 2)
                meta = yaml.safe_load(header)
                self.assertEqual(set(meta), set("id title short kind group categories domains collaborators "
                                               "related author_roles cover".split()))
                if n["kind"] == "topic":
                    prose = "".join(s for s in body.splitlines() if not s.startswith("#"))
                    self.assertTrue(200 <= len(prose) <= 600, n["id"])
                    self.assertTrue(set(demo.ledger.FIELDS.values()) <= set(n["facts"]))
            for refs in n["facts"].values():
                for r in refs:
                    self.assertEqual(set(r), set("path url at line quote tier rule".split()))
                    self.assertTrue(r["path"].startswith("examples/lab/"))
                    self.assertEqual(r["url"], r["path"]+"#L"+str(r["line"]))
                    line = (demo.ROOT/r["path"]).read_text(encoding="utf-8").splitlines()[r["line"]-1]
                    self.assertIn(r["quote"], line)
                    seen.add(r["tier"])
        self.assertEqual(seen, set(TIERS.values()))

    def test_images(self):
        self.assertEqual(self.s["_covers"].keys(), self.topics.keys())
        for k, node in self.topics.items():
            cover = self.s["_covers"][k]
            self.assertEqual(set(cover), {"kind", "source"})
            self.assertEqual(cover["kind"], "fig1")
            thumbs = node["links"]["thumbnails"]
            self.assertEqual(node["links"]["image"], thumbs["original"])
            self.assertEqual(set(thumbs), {"original", "192", "512", "width", "height"})
            self.assertEqual((thumbs["width"], thumbs["height"]), (1600,1100))
            for name, size in [("original",1600),("192",192),("512",512)]:
                self.assertTrue(thumbs[name].startswith("images/"))
                with Image.open(demo.DEMO/thumbs[name]) as image:
                    self.assertEqual(image.size, (size, round(size*1100/1600)))
                    image.verify()

    def test_semantic(self):
        self.assertEqual(set(self.s)-self.topics.keys(), {"_activity","_people","_stages","_covers","_clusters"})
        for key in self.topics:
            xy = self.s[key]
            self.assertEqual(len(xy), 2)
            self.assertTrue(all(-1 <= v <= 1 for v in xy))
            self.assertIn(self.s["_people"][key]["reach"], ["领域内", "跨领域"])
        for k,n in self.nodes.items():
            if n["kind"] == "person":
                self.assertEqual(set(self.s["_people"][k]["profile"]), set("affiliation card colleague emphasis "
                                                                        "homepage orcid relation scholar".split()))
            elif n["kind"] == "institution":
                self.assertEqual(set(self.s["_people"][k]["profile"]), {"anonymous","card"})
        clusters = self.s["_clusters"]
        self.assertTrue(5 <= len(clusters) <= 7)
        self.assertCountEqual([k for c in clusters for k in c["members"]], self.topics)
        for c in clusters:
            self.assertEqual(set(c), set("id members terms fields".split()))
            self.assertEqual(len(set(c["terms"])), 5)
            self.assertGreaterEqual(len(c["members"]), 4)
            self.assertTrue(set(c["fields"]) <= {d["name"] for d in self.p["categories"]})

    def test_activity(self):
        a = self.s["_activity"]
        self.assertEqual(set(a), {"at","topics","incomplete"})
        self.assertEqual(a["topics"].keys(), self.topics.keys())
        self.assertEqual(a["at"], int(datetime.fromisoformat(self.state["generated_at"]).timestamp()))
        for key, m in a["topics"].items():
            self.assertEqual(set(m), set("7 30 first weeks last last_human".split()))
            self.assertEqual(len(m["weeks"]), 26)
            self.assertTrue(0 < m["first"] <= m["last_human"] <= m["last"] <= a["at"]*1000)
            for period in ("7", "30"):
                self.assertEqual(set(m[period]), SIGNALS)
                self.assertTrue(3.8 <= m[period]["radius"] <= 11)
                if self.topics[key]["author"]:
                    self.assertGreaterEqual(m[period]["radius"], 5.5)
            self.assertLessEqual(m["7"]["score"], m["30"]["score"])
        self.assertTrue(all(sum(m["weeks"][j] for m in a["topics"].values()) > 0 for j in range(26)))

    def test_rebuild(self):
        first = demo.serialize(self.state)
        self.assertEqual(first, demo.serialize(demo.build()))
        self.assertEqual(json.loads(first), self.state)

    def test_relative_dates(self):
        later = demo.build(demo.DEFAULT_DATE+timedelta(days=7))["panorama"]["semantic"]
        a, b = self.s["_activity"], later["_activity"]
        self.assertEqual(b["at"]-a["at"], 7*86400)
        for k in self.topics:
            ma, mb = a["topics"][k], b["topics"][k]
            for key in ["first","last","last_human"]:
                self.assertEqual(mb[key]-ma[key], 7*86400000)
            for key in ["7","30","weeks"]:
                self.assertEqual(ma[key], mb[key])
            for u,v in zip(self.s["_stages"][k],later["_stages"][k]):
                self.assertEqual(v["date"]-u["date"], 7*86400000)

    def test_score_boundaries(self):
        now = datetime.fromisoformat("2026-12-16T23:59:59+08:00")
        events = [dict(at=(now-timedelta(days=d)).isoformat(), actor=k)
                  for d,k in [(7,"claude"),(30,"codex"),(31,"git"),(0,"file"),(-1,"agent"),(1,"author")]]
        m = demo.activity(events, now, False)
        self.assertEqual(m["7"]["claude"], 1)
        self.assertEqual(m["7"]["codex"], 0)
        self.assertEqual(m["30"]["codex"], 1)
        self.assertEqual(m["30"]["git"], 0)
        self.assertEqual(m["7"]["agent"], 0)
        self.assertEqual(m["last"]-m["last_human"], 86400000)
        expected = .5 + 2**(-30/7) + .3 * 2**(-31/7) + .05 + 2**(-1/7)
        self.assertTrue(math.isclose(m["7"]["score"], expected, abs_tol=1e-6))
        self.assertEqual(demo.activity([], now, True)["7"]["radius"], 5.5)
