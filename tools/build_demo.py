"""Build the read-only demo from the fictional lab. No clock, VCS or network input."""
import argparse
from collections import Counter, defaultdict
from datetime import date, datetime, time, timedelta, timezone
import json
import math
from pathlib import Path

from PIL import Image
import yaml

if __package__:
    from . import ledger
    from .semantic import semantic
else:
    import ledger
    from semantic import semantic

ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / "examples/lab"
DEMO = ROOT / "demo"
OUTPUT = DEMO / "data/panorama.json"
DEFAULT_DATE = date(2026, 12, 16)
ZONE = timezone(timedelta(hours=8))
WEIGHTS = {"claude": 1., "codex": 1., "gemini": 1., "agent": .15,
           "git": .3, "file": .05, "controller": .15}
HUMAN = {"claude", "codex", "gemini", "author"}
UNKNOWN = ledger.UNKNOWN


def activity(events, now, waiting):
    """Rolling counts and exponential decay. Weeks run from local Monday to Sunday."""
    start = now.replace(hour=0, minute=0, second=0) - timedelta(days=now.weekday(), weeks=25)
    weeks = [0.] * 26
    stamps, humans = [], []
    counts = {days: dict.fromkeys(WEIGHTS, 0) for days in (7, 30)}
    sums = dict.fromkeys(counts, 0.)
    for event in events:
        when = ledger.instant(event["at"])
        if when > now:
            continue
        actor = event["actor"]
        # Direct author notes have no client attribution in the compact schema.
        weight = 1. if actor == "author" else WEIGHTS[actor]
        stamp = int(when.timestamp()*1000)
        stamps.append(stamp)
        if actor in HUMAN:
            humans.append(stamp)
        if when >= start:
            weeks[(when-start).days // 7] += weight
        age = (now-when).total_seconds() / 86400
        for days, values in counts.items():
            sums[days] += weight * 2**(-age / days)
            if age <= days and actor in values:
                values[actor] += 1
    result = dict(first=min(stamps, default=None), last=max(stamps, default=None),
                  last_human=max(humans, default=None), weeks=[round(x, 3) for x in weeks])
    for days, values in counts.items():
        radius = 3.8 + 7.2 * math.log1p(sums[days]) / math.log1p(100)
        result[str(days)] = dict(values, score=round(sums[days], 6),
                                 radius=max(5.5 if waiting else 3.8, min(11., round(4*radius)/4)))
    return result


def load(name):
    return yaml.safe_load((LAB/name).read_text(encoding="utf-8"))


def dated_rows(path, offset):
    records = []
    for line in path.read_text(encoding="utf-8").splitlines():
        row = json.loads(line)
        row["at"] = (ledger.instant(row["at"]) + offset).isoformat()
        records.append(row)
    return records


def reference(path, line, at, quote, state, rule):
    name = path.relative_to(ROOT).as_posix()
    return dict(path=name, url=f"{name}#L{line}", at=at, line=line, quote=quote,
                tier=ledger.TIERS[state], rule=rule)


def identity(path, name, at):
    lines = path.read_text(encoding="utf-8").splitlines()
    number = next(i for i, line in enumerate(lines, 1)
                  if line.strip().startswith(("name:", "title:")) and name in line)
    return reference(path, number, at, name, "measured", "登记名称")


def stated(path, needle, at, after=None):
    """The line of a card or register that states a link, as edge evidence."""
    lines = path.read_text(encoding="utf-8").splitlines()
    start = next((i for i, line in enumerate(lines) if after and line.strip() == after), -1) + 1
    number = next(i for i, line in enumerate(lines[start:], start + 1) if needle in line)
    name = path.relative_to(ROOT).as_posix()
    return dict(path=name, url=f"{name}#L{number}", at=at, line=number, quote=lines[number-1].strip())


def evidence(folder, row):
    source, marker, number = row["source"].rpartition("#L")
    path = (folder/source).resolve()
    if not marker or not path.is_relative_to(folder) or not number.isdigit():
        raise ValueError(f"Invalid evidence link in {folder.name}: {row['source']}")
    lines = path.read_text(encoding="utf-8").splitlines()
    line = int(number)
    quote = row["quote"]
    if not (1 <= line <= len(lines) and quote and quote in lines[line-1]):
        raise ValueError(f"Evidence mismatch in {folder.name}: {row['source']}")
    speaker = row["by"] + (" → " + row["target"] if row.get("target") else "")
    return reference(path, line, row["at"], quote, row["state"], speaker + " · " + row["note"])


def base(kind, key, name, title, summary, proof):
    return dict(id=key, name=name, title=title, kind=kind, type=UNKNOWN,
                stage=UNKNOWN, depth=UNKNOWN, count=1, active=None, author=None,
                updated="", editable=False, domains=[], categories=[], needsReview=False,
                links={"image": ""}, summary=summary, facts={"身份": [proof]}, source=proof["path"])


def cover_for(card, key, cover):
    original = card.parent / cover
    url = f"images/{key}.png"
    if original.read_bytes() != (DEMO/url).read_bytes():
        raise ValueError(f"Stale image for {key}, rerun make_figures.py")
    with Image.open(original) as full:
        w, h = full.size
    thumbs = dict(original=url, width=w, height=h)
    for size in (192, 512):
        small = f"images/{key}-{size}.png"
        with Image.open(DEMO/small) as image:
            if image.size != (size, round(h*size/w)):
                raise ValueError(f"Incorrect thumbnail size: {small}")
        thumbs[str(size)] = small
    return dict(image=url, thumbnails=thumbs), dict(kind="fig1", source=original.relative_to(ROOT).as_posix())


def suggestion(row, folder):
    if row is None:
        return None
    ref = evidence(folder, row)
    return dict(value=row["value"], confidence="中", basis=row["note"],
                line=ref["line"], evidence=row["quote"], snapshot=ref["path"])


def check_values(row, lab, categories, partners):
    if row["state"] == "unverified":
        return
    field, value = row["field"], row["value"]
    allowed = {"stage": lab["stages"], "type": lab["types"], "paradigm": lab["paradigms"],
               "collaboration_depth": ["深度合作", "一般", "指导"]}
    if field in allowed and value not in allowed[field]:
        raise ValueError(f"Unknown {field}: {value}")
    if field == "category" and (not isinstance(value, list) or set(value)-categories.keys()):
        raise ValueError("Expected a list of known category ids")
    if field == "collaboration_depth" and row["target"] not in partners:
        raise ValueError("Depth refers to an unlisted collaborator")


def topic_data(card, meta, node, lab, categories, now, offset):
    folder = card.parent
    rows = dated_rows(folder/"ledger.jsonl", offset)
    decisions = ledger.resolve(rows)
    partners = [p["id"] for p in meta["collaborators"]]
    for row in sorted(rows, key=lambda r: ledger.instant(r["at"]), reverse=True):
        check_values(row, lab, categories, partners)
        ref = evidence(folder, row)
        node["facts"].setdefault(ledger.FIELDS[row["field"]], []).append(ref)

    def get(field, target=None):
        return decisions.get((field, target), ledger.Decision())

    waiting = get("needs_author").value is True
    events = dated_rows(folder/"activity.jsonl", offset)
    metrics = activity(events, now, waiting)
    if events:
        line, newest = max(enumerate(events, 1), key=lambda pair: ledger.instant(pair[1]["at"]))
        ref = reference(folder/"activity.jsonl", line, newest["at"], newest["summary"],
                        "measured", "末次活动 · "+newest["actor"])
        node["facts"]["更新时间"] = [ref]
    if metrics["last"]:
        node["updated"] = datetime.fromtimestamp(metrics["last"]/1000, ZONE).isoformat()
    depths = {k: get("collaboration_depth", k).value for k in partners}
    recent = metrics["last"] is not None and metrics["last"] >= (now.timestamp()-7*86400)*1000
    dimensions = [get(k) for k in ledger.FIELDS if k != "collaboration_depth"]
    dimensions += [get("collaboration_depth", k) for k in partners]
    primary = next((d for d in ["指导","深度合作","一般"] if d in depths.values()), UNKNOWN)
    node.update(stage=get("stage").value, type=get("type").value, depth=primary,
                categories=get("category").value if get("category").evidence else [],
                count=len(rows)+len(events), active=True if recent else None,
                author=True if waiting else None, needsReview=any(d.needs_review for d in dimensions),
                paradigm=[get("paradigm").value] if get("paradigm").evidence else [],
                paradigm_suggestion=suggestion(get("paradigm").suggestion, folder),
                author_roles=meta["author_roles"], author_editable=False, revision="static")
    for field in ("stage", "type", "category", "needs_author"):
        if get(field).suggestion:
            node[field+"_suggestion"] = suggestion(get(field).suggestion, folder)
    pending = {k: suggestion(get("collaboration_depth", k).suggestion, folder)
               for k in partners if get("collaboration_depth", k).suggestion}
    if pending:
        node["collaboration_depth_suggestion"] = pending
    return depths, metrics, ledger.stage_history(rows)


def build(today=DEFAULT_DATE):
    lab = load("lab.yaml")
    offset = today - date.fromisoformat(lab["reference_date"])
    now = datetime.combine(today, time(23, 59, 59), ZONE)
    at = now.isoformat()
    categories = {c["id"]: c["name"] for c in lab["categories"]}
    roles = {r["name"] for r in lab["role_deck"]}
    nodes, edges, profiles, covers, history, metrics = {}, [], {}, {}, {}, {}
    group_members, associated = defaultdict(list), defaultdict(list)
    docs, fields = {}, {}

    def add(node):
        key = node["id"]
        if key in nodes:
            raise ValueError(f"Duplicate id: {key}")
        nodes[key] = node
        return node

    def edge(a, b, relation, depth=UNKNOWN, proof=None):
        edges.append(dict(a=a, b=b, relation=relation, depth=depth, **({"evidence": proof} if proof else {})))

    for key, title in categories.items():
        proof = identity(LAB/"lab.yaml", title, at)
        node = add(base("category", "category-"+key, title, title, "", proof))
        node["categories"] = [key]
    for unit in load("institutions.yaml"):
        key, title = unit["id"], unit["name"]
        proof = identity(LAB/"institutions.yaml", title, at)
        add(base("institution", key, title, title, unit["city"], proof))
        profiles[key] = {"profile": dict(anonymous=False, card=proof["url"])}
    for p in load("people.yaml"):
        key, kind, title, unit = p["id"], p["kind"], p["name"], p["institution"]
        proof = identity(LAB/"people.yaml", title, at)
        add(base(kind, key, title, title, p["relation"], proof))
        if kind == "person":
            profile = dict(affiliation=nodes[unit]["name"], card=proof["url"], colleague=False,
                           emphasis=False, homepage=p["homepage"], orcid=None,
                           relation=p["relation"], scholar=None)
            profiles[key] = {"profile": profile}
        edge(key, unit, "单位", proof=stated(LAB/"people.yaml", f"id: {key}", at))

    for card in sorted(LAB.glob("*/*/README.md")):
        _, header, body = card.read_text(encoding="utf-8").split("---", 2)
        meta = yaml.safe_load(header)
        key, kind, title = meta["id"], meta["kind"], meta["title"]
        if {"stage","type","paradigm","author"} & meta.keys():
            raise ValueError(f"Status fields belong in the ledger: {key}")
        if kind not in {"group","topic"} or set(meta["author_roles"])-roles:
            raise ValueError(f"Invalid card: {key}")
        proof = identity(card, title, at)
        summary = next(s for s in body.splitlines() if s and not s.startswith("#"))
        node = add(base(kind, key, meta["short"], title, summary, proof))
        node.update(domains=meta["domains"], categories=meta["categories"])
        if kind == "topic":
            depths, metrics[key], history[key] = topic_data(card, meta, node, lab, categories, now, offset)
            node["links"], covers[key] = cover_for(card, key, meta["cover"])
            docs[key] = title+"\n"+body
            fields[key] = [categories[c] for c in node["categories"]]
            profiles[key] = {"reach": "跨领域" if len(node["categories"]) > 1 else "领域内"}
            group_members[meta["group"]].append(node)
            edge(meta["group"], key, "组内课题", proof=stated(card, f"group: {meta['group']}", at))
            folder = card.parent.relative_to(ROOT).as_posix()
            node["links"].update(original=f"{folder}/README.md", gallery=f"{folder}/figures",
                                 history=f"{folder}/ledger.jsonl")
            for partner in meta["collaborators"]:
                other = partner["id"]
                relation = partner["relation"]
                # Mentoring is a depth, not a separate link type in the renderer.
                edge(key, other, "合作" if relation == "指导" else relation, depths[other],
                     proof=stated(card, f"id: {other}", at, after="collaborators:"))
                associated[other].append(node)
            for link in meta["related"]:
                edge(key, link["id"], link["relation"], proof=stated(card, f"id: {link['id']}", at, after="related:"))
        for c in node["categories"]:
            edge(key, "category-"+c, "大类", proof=stated(card, f"- {c}", at, after="categories:"))
            if kind == "topic":
                associated["category-"+c].append(node)

    for link in edges:
        a, b = link["a"], link["b"]
        if a not in nodes or b not in nodes or a == b:
            raise ValueError(f"Invalid edge {a} -> {b}")
        if link["relation"] == "单位":
            associated[b].extend(associated[a])
    for key, members in {**associated, **group_members}.items():
        node = nodes[key]
        by_id = {m["id"]: m for m in members}
        node.update(count=len(by_id), updated=max((m["updated"] for m in members), default=""),
                    active=True if any(m["active"] for m in members) else None)
        if node["kind"] == "category":
            node["summary"] = "、".join(m["name"] for m in members)
        elif node["kind"] != "group":
            count = Counter(c for m in by_id.values() for c in m["categories"])
            node["categories"] = [name for name, _ in count.most_common()]
    coordinates = semantic(docs, fields)
    coordinates.update(_covers=covers, _stages=history, _people=profiles,
                       _activity=dict(topics=metrics, at=int(now.timestamp()), incomplete=False))
    panorama = dict(captured_at=at, categories=lab["categories"], role_deck=lab["role_deck"],
                    nodes=list(nodes.values()), edges=edges, semantic=coordinates)
    layout = dict(version=1, positions={}, tags={}, groups={}, views={}, lens="terrain",
                  basins={}, tracks=tracks(nodes, metrics), closed_annotations=[], layers={}, revision=0)
    return dict(version=1, mode="static", generated_at=at, panorama=panorama, layout=layout)


def tracks(nodes, metrics):
    """The rail beside the plate: the busiest main-line work, and a few parked ideas."""
    def heat(n):
        return (-(metrics.get(n["id"], {}).get("7", {}).get("score") or 0), n["updated"] or "", n["id"])
    topics = [n for n in nodes.values() if n["kind"] == "topic"]
    focus = sorted((n for n in topics if n["stage"] in ("主线", "成稿")), key=heat)[:4]
    park = sorted((n for n in topics if n["stage"] == "想法"), key=lambda n: (n["updated"] or "", n["id"]), reverse=True)[:3]
    row = lambda n: dict(key=n["id"], title=n["title"], ids=[n["id"]])
    return dict(focus=[row(n) for n in focus], park=[row(n) for n in park])


def serialize(state):
    return (json.dumps(state, ensure_ascii=False, allow_nan=False, indent=2)+"\n").encode("utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--today", type=date.fromisoformat, default=DEFAULT_DATE, metavar="YYYY-MM-DD")
    args = parser.parse_args()
    data = serialize(build(args.today))
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_bytes(data)
    print(f"{OUTPUT.relative_to(ROOT).as_posix()} ({len(data)} bytes)")


if __name__ == "__main__":
    main()
