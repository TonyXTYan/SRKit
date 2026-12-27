"""Renders the Markdown pages in docs/ (and the generated Python reference) to HTML under a site directory.

Markdown goes through marked and Temml (run with npx, versions pinned below); this script wraps each page in the site's
template and turns links to .md pages into links to .html pages. The Rust and JavaScript references are built
by tools/build_site.sh.

    python3 -I tools/build_docs.py _site/docs
"""
import html
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
MARKED = "marked@15.0.12"
TEMML = "temml@0.11.0"

TEMPLATE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · SRKit docs</title>
<link rel="stylesheet" href="{up}docs.css">
</head>
<body>
<nav><a href="{up}../">SRKit</a> · <a href="{up}index.html">Docs</a> · <a href="{up}labs.html">Labs</a> · <a href="{up}conventions.html">Conventions</a>
· <a href="{up}rust/srkit_core/index.html">Rust</a> · <a href="{up}js/index.html">JavaScript</a>
· <a href="{up}python.html">Python</a></nav>
<main>
{body}
</main>
</body>
</html>
"""

CSS = """:root { color-scheme: dark light;
  --bg: #0d0f14; --panel: #151922; --line: #262c3a; --text: #e6e4dc; --muted: #9a9a92; --accent: #6fb0ff;
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
@media (prefers-color-scheme: light) {
  :root { --bg: #f7f6f2; --panel: #ffffff; --line: #dedcd3; --text: #1a1a19; --muted: #5f5e58; --accent: #1f6fd1; } }
body { margin: 0; background: var(--bg); color: var(--text);
  font: 16px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
nav { padding: 12px 20px; border-bottom: 1px solid var(--line); font-size: 0.92rem; }
main { max-width: 820px; margin: 0 auto; padding: 8px 20px 64px; }
a { color: var(--accent); }
h1 { font-size: 1.9rem; margin: 28px 0 8px; }
h2 { font-size: 1.3rem; margin: 36px 0 10px; padding-top: 10px; border-top: 1px solid var(--line); }
h3 { font-size: 1.05rem; margin: 24px 0 6px; }
code, pre { font-family: var(--mono); font-size: 0.88em; }
pre { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 12px 14px; overflow-x: auto; }
table { border-collapse: collapse; margin: 12px 0; display: block; overflow-x: auto; }
th, td { text-align: left; vertical-align: top; padding: 6px 12px 6px 0; border-bottom: 1px solid var(--line); }
th { color: var(--muted); font-weight: 600; }
math { font-family: "Latin Modern Math", "STIX Two Math", "Cambria Math", math; }
.display-math { overflow-x: auto; padding: 0.4em 0; }
"""


def render(md: str) -> str:
    out = subprocess.run(["npx", "-y", "-p", MARKED, "-p", TEMML, "node", str(ROOT / "tools" / "render_docs.cjs")], input=md, capture_output=True, text=True, check=True)
    body = out.stdout
    # links between pages: page.md -> page.html (keeps any #fragment)
    return re.sub(r'href="(?!https?:)([^"#]+)\.md(#[^"]*)?"', lambda m: f'href="{m[1]}.html{m[2] or ""}"', body)


def page(md: str, depth: int) -> str:
    title = next((l[2:].strip() for l in md.splitlines() if l.startswith("# ")), "SRKit")
    return TEMPLATE.format(title=html.escape(title), up="../" * depth, body=render(md))


def main() -> None:
    out = pathlib.Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    (out / "docs.css").write_text(CSS, encoding="utf-8")
    docs = ROOT / "docs"
    pages = {"index.md": None, "labs.md": None, "conventions.md": None, "performance.md": None}
    for name in pages:
        (out / name.replace(".md", ".html")).write_text(page((docs / name).read_text(encoding="utf-8"), 0), encoding="utf-8")
    # pictures the pages link to (the performance charts, from bench/tools/plot_performance.py)
    if (docs / "img").is_dir():
        shutil.copytree(docs / "img", out / "img", dirs_exist_ok=True)
    (out / "examples").mkdir(exist_ok=True)
    for f in sorted((docs / "examples").glob("*.md")):
        (out / "examples" / f"{f.stem}.html").write_text(page(f.read_text(encoding="utf-8"), 1), encoding="utf-8")
    py = subprocess.run([sys.executable, "-I", str(ROOT / "tools" / "pyi_to_md.py")], capture_output=True, text=True, check=True)
    (out / "python.html").write_text(page(py.stdout, 0), encoding="utf-8")
    print(f"docs pages written to {out}")


if __name__ == "__main__":
    main()
