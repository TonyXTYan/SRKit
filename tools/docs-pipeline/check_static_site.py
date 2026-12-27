#!/usr/bin/env python3
"""Verify every static local href/src/poster and HTML fragment in the staged Site.

This checks the assembled preview, not just the documentation subset; external
links and dynamically constructed links are intentionally outside this gate.
"""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
import sys

if len(sys.argv) != 2:
    sys.exit('usage: python check_static_site.py ASSEMBLED_SITE_ROOT')
ROOT = Path(sys.argv[1]).resolve()
if not ROOT.is_dir():
    sys.exit('site root must be an existing directory')

class Document(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.refs = []
        self.ids = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get('id'):
            self.ids.add(attrs['id'])
        for key in ('href', 'src', 'poster'):
            if attrs.get(key):
                self.refs.append((tag, key, attrs[key]))

pages = {}
for path in ROOT.rglob('*.html'):
    doc = Document()
    doc.feed(path.read_text(encoding='utf-8'))
    pages[path] = doc

checks = 0
errors = []
for source, doc in pages.items():
    for tag, attr, link in doc.refs:
        parsed = urlsplit(link)
        if parsed.scheme or parsed.netloc or not (parsed.path or parsed.fragment):
            continue
        path = unquote(parsed.path)
        target = (ROOT / path.lstrip('/') if path.startswith('/') else source.parent / path).resolve() if path else source
        if target.is_dir():
            target /= 'index.html'
        checks += 1
        if not target.is_relative_to(ROOT) or not target.is_file():
            errors.append((source.relative_to(ROOT), attr, link, 'missing or outside site'))
        elif parsed.fragment and target in pages and unquote(parsed.fragment) not in pages[target].ids and parsed.fragment != 'top':
            errors.append((source.relative_to(ROOT), attr, link, 'missing HTML fragment'))

print(f'{len(pages)} HTML documents, {checks} local references, {len(errors)} failures')
for e in errors:
    print(*e, sep=' | ')
if not pages or errors:
    sys.exit(1)
