from datetime import datetime
import unittest

from tools.ledger import UNKNOWN, resolve, stage_history


def claim(value, state="author-said", by="author", day=1, field="stage", **kwargs):
    return dict(at=f"2026-10-{day:02}T09:14:00+08:00", field=field, value=value,
                state=state, by=by, note="记录原因", **kwargs)


class TestLedger(unittest.TestCase):
    def test_author_precedence_and_recency(self):
        rows = [claim("主线", "author-confirmed", day=2), claim("探索"),
                claim("成稿", "measured", "file", 3),
                claim("投稿或完成", "agent-inferred", "agent:scout", 4),
                claim(None, "unverified", "agent:curator", 5)]
        decision = resolve(reversed(rows))["stage", None]
        self.assertEqual(decision.value, "主线")
        self.assertFalse(decision.needs_review)
        self.assertIsNone(decision.suggestion)
        self.assertEqual(resolve(rows+[claim("想法", day=6)])["stage", None].value, "想法")

    def test_measurement_beats_inference(self):
        rows = [claim("想法", "measured", "file"), claim("探索", "measured", "git", 2),
                claim("主线", "agent-inferred", "agent:scout", 3)]
        self.assertEqual(resolve(rows)["stage", None].value, "探索")
        self.assertEqual(stage_history(rows), [])

    def test_latest_proposal_is_not_a_fact(self):
        rows = [claim("想法", "agent-inferred", "agent:scout"),
                claim("探索", "agent-inferred", "agent:curator", 2),
                claim(None, "unverified", "agent:curator", 3)]
        decision = resolve(rows)["stage", None]
        self.assertEqual(decision.value, UNKNOWN)
        self.assertTrue(decision.needs_review)
        self.assertEqual(decision.suggestion, rows[1])
        self.assertIsNone(decision.evidence)
        unknown = resolve(rows[-1:])["stage", None]
        self.assertEqual(unknown.value, UNKNOWN)
        self.assertIsNone(unknown.suggestion)

    def test_reject_false_attribution_even_if_superseded(self):
        for state in ("author-confirmed", "author-said"):
            for actor in ("agent:curator", "git", "file"):
                with self.subTest(state=state, actor=actor), self.assertRaisesRegex(ValueError, "by=author"):
                    resolve([claim("主线", state, actor), claim("探索", day=2)])

    def test_history_only_changes_between_author_values(self):
        rows = [claim("主线", "author-confirmed", day=4), claim("探索", day=2),
                claim("探索", day=1), claim("成稿", "measured", "file", 3),
                claim("想法", "agent-inferred", "agent:scout", 5),
                claim("探索", day=6), claim(None, "unverified", "file", 7)]
        moves = stage_history(rows)
        self.assertEqual([(m["from"], m["to"]) for m in moves], [("探索","主线"), ("主线","探索")])
        self.assertEqual(moves[0]["date"], int(datetime.fromisoformat(rows[0]["at"]).timestamp()*1000))

    def test_depth_is_independent_per_person(self):
        a = claim("一般", field="collaboration_depth", target="p")
        b = claim("指导", field="collaboration_depth", target="q")
        c = claim("深度合作", field="collaboration_depth", target="p", day=2)
        decisions = resolve([a,b,c])
        self.assertEqual(decisions["collaboration_depth","p"].value, "深度合作")
        self.assertEqual(decisions["collaboration_depth","q"].value, "指导")
        with self.assertRaises(ValueError):
            resolve([claim("一般", field="collaboration_depth")])

    def test_false_is_distinct_from_missing(self):
        d = resolve([claim(False, field="needs_author")])["needs_author",None]
        self.assertIs(d.value, False)
        self.assertFalse(d.needs_review)
        with self.assertRaises(ValueError):
            resolve([claim("false", field="needs_author")])

    def test_same_rank_compares_instants_then_source_order(self):
        early = claim("想法")
        late = dict(claim("探索"), at="2026-10-01T02:00:00+00:00")
        self.assertEqual(resolve([late, early])["stage",None].value, "探索")
        self.assertEqual(resolve([late, dict(late, value="主线")])["stage",None].value, "主线")
