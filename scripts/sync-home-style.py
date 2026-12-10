"""Embed the shared stylesheet in the static homepage so its first paint needs only HTML."""
from argparse import ArgumentParser
from pathlib import Path

parser = ArgumentParser(description=__doc__)
parser.add_argument("--check", action="store_true")
args = parser.parse_args()

root = Path(__file__).resolve().parents[1]
homepage = root / "index.html"
html = homepage.read_text(encoding="utf-8")
style = (root / "style.css").read_text(encoding="utf-8").rstrip()
start = html.index('<style id="home-style">') + len('<style id="home-style">')
end = html.index("</style>", start)
updated = html[:start] + "\n" + style + "\n    " + html[end:]
if html != updated:
    if args.check:
        raise SystemExit("Refresh the homepage CSS with python3 scripts/sync-home-style.py")
    homepage.write_text(updated, encoding="utf-8")
