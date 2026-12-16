"""Scan repository text and PNG metadata for local identifiers before publication."""
import argparse
import codecs
from pathlib import Path
import re
import sys

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OCTET = r"(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)"
RULES = {
    "drive": r"(?<![a-zA-Z0-9_])[a-zA-Z]:[\\/]+[^\s\x22'<>]*",
    "home": r"[/]Users/[^\s/\x22'<>]*",
    "email": r"[\w.+%-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b",
    "local": r"\.[l]ocal(?![a-zA-Z0-9_-])",
    "endpoint": rf"(?<![\d.]){OCTET}(?:\.{OCTET}){{3}}:\d{{1,5}}(?!\d)|\[[0-9a-f:]*:[0-9a-f:]*\]:\d{{1,5}}",
    # Token-like lowercase hex with both digits and letters; padding such as AAAA... is not a token.
    "hex": r"(?<![0-9a-fA-F])(?=[a-f0-9]*\d)(?=[a-f0-9]*[a-f])[a-f0-9]{32,}(?![0-9a-fA-F])",
}
PATTERNS = [(name, re.compile(expr, 0 if name == "hex" else re.IGNORECASE)) for name, expr in RULES.items()]
# Public exceptions kept in the repository, such as third-party authors named in vendored files.
ALLOW = ROOT / "tools" / "privacy-allow.txt"


def read_words(path):
    if not path:
        return []
    return [s.strip() for s in path.read_text(encoding="utf-8-sig").splitlines() if s.strip()]


def patterns(words):
    """Latin words match whole words only, so a short acronym does not hit inside ordinary English."""
    def one(word):
        expr = re.escape(word)
        if re.fullmatch(r"[\x00-\x7f]+", word):
            expr = r"(?<![A-Za-z0-9])" + expr + r"(?![A-Za-z0-9])"
        return re.compile(expr, re.IGNORECASE)
    return [one(word) for word in words]


def hits(text, deny=(), allow=()):
    """An exception suppresses only the covered span, never its entire line."""
    for number, line in enumerate(text.splitlines(), 1):
        exclusions = [m.span() for regex in allow for m in regex.finditer(line)]
        for label, regex in [*PATTERNS, *(("deny", r) for r in deny)]:
            for match in regex.finditer(line):
                if not any(a <= match.start() and b >= match.end() for a, b in exclusions):
                    yield number, label, match.group()


def as_text(value):
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")
    return str(value)


def metadata(image):
    """Pillow exposes tEXt, zTXt and iTXt after load, including trailing chunks."""
    image.load()
    for key, value in image.info.items():
        if key != "exif":
            yield f"{key}={as_text(value)}"
    exif = image.getexif()
    for table in [exif, *(exif.get_ifd(tag) for tag in (34665, 34853) if tag in exif)]:
        for key, value in table.items():
            yield f"{key}={as_text(value)}"


def contents(path):
    raw = path.read_bytes()
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        with Image.open(path) as image:
            return "\n".join(metadata(image))
    if raw.startswith((codecs.BOM_UTF32_LE, codecs.BOM_UTF32_BE)):
        return raw.decode("utf-32")
    if raw.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        return raw.decode("utf-16")
    if b"\x00" in raw:
        return ""
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("gb18030", errors="replace")


def scan(root, deny=(), allow=()):
    denied, allowed = patterns(deny), patterns(allow)
    for path in sorted(root.rglob("*")):
        rel = path.relative_to(root)
        if ".git" in rel.parts or not path.is_file() or path.is_symlink():
            continue
        try:
            for line, rule, match in hits(contents(path), denied, allowed):
                yield rel.as_posix(), line, rule, match
        except (OSError, ValueError, SyntaxError) as error:
            yield rel.as_posix(), 0, "unreadable", type(error).__name__


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--denylist", type=Path, help="private file, one literal per line")
    parser.add_argument("--allow", type=Path, help="exceptions, one literal per line")
    args = parser.parse_args()
    found = False
    for name, line, rule, word in scan(ROOT, read_words(args.denylist),
                                       read_words(ALLOW if ALLOW.exists() else None) + read_words(args.allow)):
        found = True
        print(f"{name}:{line} [{rule}] {word}")
    if not found:
        print("No privacy matches.")
    return int(found)


if __name__ == "__main__":
    sys.exit(main())
