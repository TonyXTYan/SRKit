#!/usr/bin/env python3
"""Add native kit navigation to generated shared docs, without altering claims/compiler."""
from pathlib import Path
import argparse
import hashlib
import json
import re
import shutil

def integrate(root: Path, kit: str, module: Path) -> int:
    docs = root / "docs"
    if not (docs / "agent-index.json").is_file():
        return 0  # opt-in shared docs only
    canonical = docs / "agent-index.json"
    before_manifest = canonical.read_bytes()
    manifest = json.loads(before_manifest)
    if "navigation_projection" in manifest:
        raise ValueError("navigation projection already present; regenerate the compiler output first")
    digest = lambda data: hashlib.sha256(data).hexdigest()
    pages = {}
    for entry in manifest["pages"]:
        route = entry["human_route"].split("/docs/",1)[1]
        candidate = docs / route
        if not candidate.is_relative_to(docs) or ".." in Path(route).parts:
            raise ValueError("invalid compiled page route")
        if route in pages:
            raise ValueError(f"duplicate manifest route: {route}")
        pages[route] = entry
    records = []
    projections = []
    count = 0
    for path in sorted(docs.rglob("*.html")):
        body_before = path.read_bytes()
        text = body_before.decode("utf-8")
        if '<header class="site-header">' not in text or f'data-kit="{kit}"' not in text:
            continue  # native delegated rustdoc/TypeDoc are not compiled pages
        route = path.relative_to(docs).as_posix()
        expected = pages.get(route)
        original_hash = digest(body_before)
        if not expected or expected["html_sha256"] != original_hash:
            raise ValueError(f"{path}: compiler HTML hash did not match")
        article = re.search(r'<article(?:\s[^>]*)?>.*?</article>', text, re.S)
        if not article:
            raise ValueError(f"{path}: missing compiled article")
        depth = len(path.relative_to(root).parts) - 1
        up = "../" * depth
        local = "../" * (depth - 1)
        old = re.compile(r'<a data-native-route="true" href="[^"]*index\.html">'+re.escape(kit)+r' showcase</a>')
        count_old = len(old.findall(text))
        if count_old != 2:
            raise ValueError(f"{path}: expected two native showcase links, got {count_old}")
        nav = (
            f'<a data-native-route="true" data-kit-destination="home" href="{up}index.html">Home</a>'
            f'<a data-native-route="true" data-kit-destination="showcase" href="{up}#catalogue">Simulations</a>'
            f'<a data-native-route="true" data-kit-destination="docs" aria-current="page" href="{local}index.html">Documentation</a>'
        )
        text = old.sub(nav, text, count=1)
        footer = (f'<a data-native-route="true" data-kit-destination="home" href="{up}index.html">{kit} home</a>'
                  f'<a data-native-route="true" data-kit-destination="showcase" href="{up}#catalogue">{kit} simulations</a>')
        text = old.sub(footer, text, count=1)
        text = text.replace('<div class="header-links">','<div class="header-links" role="navigation" aria-label="Kit navigation">',1)
        text = text.replace('<body ', '<body data-kit-page="docs" ', 1)
        text = text.replace('</head>',f'<script type="module" src="{local}site-nav.mjs"></script></head>',1)
        projected_article = re.search(r'<article(?:\s[^>]*)?>.*?</article>', text, re.S)
        if not projected_article or projected_article.group() != article.group():
            raise ValueError(f"{path}: article changed during navigation projection")
        after = text.encode("utf-8")
        projected_hash = digest(after)
        expected["compiler_html_sha256"] = original_hash
        expected["html_sha256"] = projected_hash
        records.append({"route": route, "compiler_html_sha256": original_hash,
                        "html_sha256": projected_hash, "article_sha256": digest(article.group().encode("utf-8"))})
        projections.append((path, after))
        count += 1
    if not count or count != len(pages):
        raise ValueError(f"navigation projection processed {count} of {len(pages)} manifest pages")
    # Validate all source pages before writing any projection.
    for path, payload in projections:
        path.write_bytes(payload)
    shutil.copyfile(module, docs / "site-nav.mjs")
    (docs / "compiler-agent-index.json").write_bytes(before_manifest)
    projection = {"schema_version": 1, "kind": "native-navigation-only",
        "kit": kit, "source_revision": manifest["revision"],
        "compiler_agent_index_sha256": digest(before_manifest),
        "adapter_sha256": digest(Path(__file__).read_bytes()),
        "module_sha256": digest(module.read_bytes()), "pages": records}
    projection_bytes = (json.dumps(projection, indent=2, sort_keys=True) + "\n").encode()
    (docs / "navigation-projection.json").write_bytes(projection_bytes)
    manifest["navigation_projection"] = {
        "kind": "native-navigation-only", "manifest": "navigation-projection.json",
        "manifest_sha256": digest(projection_bytes), "compiler_agent_index": "compiler-agent-index.json",
        "compiler_agent_index_sha256": digest(before_manifest),
        "note": "html_sha256 identifies delivered HTML; compiler_html_sha256 identifies the unmodified compiler output. The article bytes are unchanged."
    }
    canonical.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return count

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("root", type=Path)
    p.add_argument("kit", choices=("SRKit","GRKit","QMKit","EMKit","ThermoKit"))
    p.add_argument("module", type=Path)
    args = p.parse_args()
    print(f"Site navigation: {integrate(args.root,args.kit,args.module)} shared documentation pages")
