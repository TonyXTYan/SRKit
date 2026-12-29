"""Renders the Markdown pages in docs/ (and the generated Python reference) to HTML under a site directory.

Markdown goes through marked, and its formulas through Temml (run with npx, versions pinned below); this script turns links to .md pages into links
to .html pages, and labs/tools/pages/docs.mjs puts the look of the site around each page. The Rust and JavaScript references are
built by tools/build_site.sh.

    python3 -I tools/build_docs.py _site/docs
"""
import html
import json
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
MARKED = "marked@15.0.12"
TEMML = "temml@0.11.0"

CODE = "https://github.com/TonyXTYan/SRKit"
# The list at the left of every page. Rust and JavaScript are references that other tools write, in a look of their own.
MENU = [
    ["Start", [["", "Overview"], ["conventions.html", "Conventions"], ["labs.html", "The labs"], ["performance.html", "Performance"]]],
    ["Worked examples", []],
    ["Reference", [["python.html", "Python"], ["rust/srkit_core/index.html", "Rust", True], ["js/index.html", "JavaScript", True]]],
]


def render(md: str) -> str:
    out = subprocess.run(["npx", "-y", "-p", MARKED, "-p", TEMML, "node", str(ROOT / "tools" / "render_docs.cjs")], input=md, capture_output=True, text=True, check=True)
    body = out.stdout
    # links between pages: page.md -> page.html (keeps any #fragment)
    return re.sub(r'href="(?!https?:)([^"#]+)\.md(#[^"]*)?"', lambda m: f'href="{m[1]}.html{m[2] or ""}"', body)


DARK = re.compile(r"@media ?\(prefers-color-scheme: ?dark\) ?\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}")


def in_both_styles(out: pathlib.Path, body: str) -> str:
    """A chart goes by the reader's computer, dark or light, and a page by its own button. So a page has the chart twice, and shows the one of its style."""
    def both(m: re.Match) -> str:
        chart = out / m[1]
        text = chart.read_text(encoding="utf-8")
        if not DARK.search(text):
            return m[0]
        for style, put in (("dark", r"\1"), ("light", "")):
            chart.with_suffix(f".{style}.svg").write_text(DARK.sub(put, text), encoding="utf-8")
        stem = m[1].removesuffix(".svg")
        return "".join(f'<img class="when-{style}" src="{stem}.{style}.svg"{m[2]}>' for style in ("dark", "light"))
    return re.sub(r'<img src="([^":]+\.svg)"([^>]*)>', both, body)


def page(name: str, md: str) -> dict:
    title = next((l[2:].strip() for l in md.splitlines() if l.startswith("# ")), "SRKit")
    body = render(md)
    first = re.search(r"</h1>\s*<p>(.*?)</p>", body, re.S)
    about = html.unescape(re.sub(r"<[^>]*>", "", first[1])).split(". ")[0].rstrip(".") + "." if first else ""
    # labs.md has a list of its parts already
    return {"file": name, "title": title, "description": " ".join(about.split()), "body": body, "contents": name != "labs.html"}


def main() -> None:
    out = pathlib.Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    docs = ROOT / "docs"
    # pictures the pages link to (the performance charts, from bench/tools/plot_performance.py)
    if (docs / "img").is_dir():
        shutil.copytree(docs / "img", out / "img", dirs_exist_ok=True)
    pages = [page(f"{name}.html", (docs / f"{name}.md").read_text(encoding="utf-8")) for name in ("index", "labs", "conventions", "performance")]
    for it in pages:
        it["body"] = in_both_styles(out, it["body"])
    examples = [page(f"examples/{f.stem}.html", f.read_text(encoding="utf-8")) for f in sorted((docs / "examples").glob("*.md"))]
    py = subprocess.run([sys.executable, "-I", str(ROOT / "tools" / "pyi_to_md.py")], capture_output=True, text=True, check=True)
    menu = [[group, [[it["file"], it["title"].split(". ", 1)[-1]] for it in examples] if group == "Worked examples" else its] for group, its in MENU]
    site = {"kit": "SRKit", "code": CODE, "menu": menu, "links": [["", "Documentation"], [CODE, "Code"]], "pages": [*pages, *examples, page("python.html", py.stdout)]}
    subprocess.run(["node", str(ROOT / "labs" / "tools" / "pages" / "docs.mjs"), str(out)], input=json.dumps(site), text=True, check=True)
    print(f"docs pages written to {out}")


if __name__ == "__main__":
    main()
