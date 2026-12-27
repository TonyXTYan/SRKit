#!/usr/bin/env python3
"""Finish and audit the opt-in shared native SRKit site, including native API files."""
from html import escape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
from urllib.parse import unquote, urlsplit


def crate_names(root):
    # Rustdoc publishes its actual workspace crate inventory here.
    match = re.search(r'window\.ALL_CRATES\s*=\s*(\[[^\n]*\]);',
                      (root / "crates.js").read_text(encoding="utf-8"))
    if not match:
        raise ValueError("Rustdoc crate inventory not found")
    names = json.loads(match[1])
    if (not isinstance(names, list) or not names or len(names) != len(set(names))
            or not all(isinstance(name, str) and re.fullmatch(r"\w+", name, re.ASCII)
                       and (root / name / "index.html").is_file() for name in names)):
        raise ValueError("Rustdoc inventory does not match generated crate indexes")
    return names


def rust_index(site):
    root = site / "docs/rust"
    names = crate_names(root)
    dest = root / "index.html"
    if dest.exists():
        # Preserve native Rustdoc's own index if a newer toolchain supplies it.
        return
    links = "\n".join(f'<li><a href="{escape(name)}/index.html"><code>{escape(name)}</code></a></li>'
                      for name in names)
    dest.write_text(
        '<!doctype html>\n<html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        '<title>Rust API reference · SRKit</title>'
        '<style>:root{color-scheme:light dark}body{font:16px/1.6 system-ui,sans-serif;'
        'max-width:52rem;margin:2rem auto;padding:0 1rem}a:focus-visible{outline:2px solid;'
        'outline-offset:3px}li{margin:.4rem 0}</style></head><body>'
        '<nav aria-label="Documentation"><a href="../index.html">SRKit documentation</a></nav>'
        '<main><h1>Rust API reference</h1><p>Crates in this generated workspace reference.</p>'
        '<ul>' + links + '</ul></main></body></html>\n', encoding="utf-8")
    print(f"Rustdoc index: {len(names)} actual generated crates")


class Document(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.refs = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id"):
            self.ids.add(attrs["id"])
        self.refs.extend((key, attrs[key]) for key in ("href", "src", "poster") if attrs.get(key))


def audit(site):
    site = site.resolve()
    rust = site / "docs/rust"
    pages = {}
    for path in site.rglob("*.html"):
        doc = Document()
        doc.feed(path.read_text(encoding="utf-8"))
        pages[path] = doc
    index = pages.get(rust / "index.html")
    if not index:
        raise ValueError("Missing native Rustdoc index")
    hrefs = {ref for key, ref in index.refs if key == "href"}
    if not {name + "/index.html" for name in crate_names(rust)} <= hrefs:
        raise ValueError("Rustdoc root index is missing generated crates")
    checks = raw_ids = line_ranges = 0
    errors = []
    for source, doc in pages.items():
        for attr, link in doc.refs:
            parsed = urlsplit(link)
            if parsed.scheme or parsed.netloc or not (parsed.path or parsed.fragment):
                continue
            path = unquote(parsed.path)
            target = (site / path.lstrip("/") if path.startswith("/") else source.parent / path).resolve() if path else source
            if target.is_dir():
                target /= "index.html"
            checks += 1
            if not target.is_relative_to(site) or not target.is_file():
                errors.append((source.relative_to(site), attr, link, "missing or outside site"))
                continue
            if not parsed.fragment or target not in pages:
                continue
            fragment = parsed.fragment
            ids = pages[target].ids
            if unquote(fragment) in ids or fragment == "top":
                continue
            # Rustdoc stores literal percent-encoded IDs for generic types.
            if target.is_relative_to(rust) and fragment in ids:
                raw_ids += 1
                continue
            # Rustdoc uses JS to highlight source line ranges. Require both
            # endpoints to exist; do not claim to verify runtime interaction.
            span = re.fullmatch(r"(\d+)-(\d+)", fragment)
            if (target.is_relative_to(rust / "src") and span
                    and int(span[1]) <= int(span[2]) and set(span.groups()) <= ids):
                line_ranges += 1
                continue
            errors.append((source.relative_to(site), attr, link, "missing HTML fragment"))
    print(f"{len(pages)} HTML documents; {checks} local references; "
          f"{raw_ids} literal Rustdoc IDs; {line_ranges} source ranges with endpoints; {len(errors)} failures")
    for error in errors:
        print(*error, sep=" | ")
    if not pages or errors:
        raise ValueError("Assembled native site link audit failed")


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in ("rust-index", "check"):
        sys.exit("usage: shared_native_site.py {rust-index|check} SITE")
    try:
        (rust_index if sys.argv[1] == "rust-index" else audit)(Path(sys.argv[2]).resolve())
    except (ValueError, OSError) as err:
        sys.exit(str(err))
