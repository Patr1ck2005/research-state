"""Resolve statements by authority, then by instant, then by JSONL line order.

The key for a depth statement includes its target. Other keys have target None.
An unresolved suggestion is visible independently of the displayed value.
"""
from dataclasses import dataclass
from datetime import datetime
import re

UNKNOWN = "待核"
TIERS = {
    "author-said": "作者原意",
    "author-confirmed": "作者确认",
    "measured": "实测或原始数据",
    "agent-inferred": "Agent 推断或建议",
    "unverified": UNKNOWN,
}
RANK = dict(zip(TIERS, (3, 3, 2, 1, 0)))
FIELDS = {
    "stage": "进度", "type": "类型", "paradigm": "取向", "category": "大类",
    "needs_author": "作者处理", "collaboration_depth": "合作深度",
}


def instant(value):
    dt = datetime.fromisoformat(value)
    if dt.utcoffset() is None:
        raise ValueError(f"Expected a timezone offset in {value}")
    return dt


def validate(row):
    field, state, by = row["field"], row["state"], row["by"]
    instant(row["at"])
    if field not in FIELDS or state not in TIERS:
        raise ValueError(f"Unknown field or state: {field}, {state}")
    if not re.fullmatch(r"author|git|file|agent:[\w.-]+", by):
        raise ValueError(f"Unknown speaker: {by}")
    if RANK[state] == 3 and by != "author":
        raise ValueError(f"{state} requires by=author")
    if state == "agent-inferred" and not by.startswith("agent:"):
        raise ValueError("Agent suggestions require a named agent")
    if (field == "collaboration_depth") != bool(row.get("target")):
        raise ValueError("Only collaboration_depth requires a target")
    if state == "unverified":
        return
    value = row["value"]
    if value is None or value == "" or value == [] or value == UNKNOWN:
        raise ValueError(f"Missing value for {field}")
    if field == "needs_author" and (type(value) is not bool or not row.get("note")):
        raise ValueError("needs_author requires a boolean and a reason in note")


@dataclass(frozen=True)
class Decision:
    value: object = UNKNOWN
    evidence: dict | None = None
    suggestion: dict | None = None

    @property
    def needs_review(self):
        return self.evidence is None


def resolve(rows):
    """Resolve all fields. An unverified statement never retracts stronger evidence."""
    winners = {}
    for index, row in enumerate(rows):
        validate(row)
        key = row["field"], row.get("target")
        rank = RANK[row["state"]]
        candidate = rank, instant(row["at"]), index, row
        if key not in winners or candidate[:3] > winners[key][:3]:
            winners[key] = candidate
    return {key: (Decision(row["value"], row) if rank >= 2 else
                  Decision(suggestion=row if rank == 1 else None))
            for key, (rank, _, _, row) in winners.items()}


def stage_history(rows):
    """Emit transitions between direct author statements or author approvals only."""
    previous, moves = None, []
    for row in sorted(rows, key=lambda r: instant(r["at"])):
        validate(row)
        if row["field"] != "stage" or RANK[row["state"]] != 3:
            continue
        current = row["value"]
        if previous is not None and previous != current:
            moves.append({"date": int(instant(row["at"]).timestamp() * 1000),
                          "from": previous, "to": current})
        previous = current
    return moves
