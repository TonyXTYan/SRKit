#!/usr/bin/env python3
"""Write SITE/sitemap.xml listing every public HTML page of a built static site.

    python3 -I tools/sitemap.py SITE BASE_URL [--exclude GLOB ...] [--lastmod YYYY-MM-DD]

BASE_URL is the address SITE is served at, ending in "/" (for a project site, https://<user>.github.io/<repo>/).
A sitemap may only list addresses under its own folder, so this lists only SITE's pages. Left out: pages whose
<meta name="robots"> says noindex, pages that only redirect (<meta http-equiv="refresh">), and any page whose path
relative to SITE matches an --exclude glob (fnmatch, e.g. 'dev-*' or 'docs/rust/src/*'). index.html is listed as
its folder ("dir/"). Search engines find the file through a "Sitemap:" line in the robots.txt at the domain root.
"""
import argparse
import fnmatch
import os
import re
import sys
from xml.sax.saxutils import escape

NOINDEX = re.compile(r'<meta\s[^>]*name=["\']robots["\'][^>]*content=["\'][^"\']*noindex', re.I)
NOINDEX2 = re.compile(r'<meta\s[^>]*content=["\'][^"\']*noindex[^"\']*["\'][^>]*name=["\']robots["\']', re.I)
REFRESH = re.compile(r'<meta\s[^>]*http-equiv=["\']refresh["\']', re.I)
LIMIT = 50000  # the protocol's limit for one file


def pages(site, excludes):
    for root, dirs, files in os.walk(site):
        dirs.sort()
        for name in sorted(files):
            if not name.endswith('.html'):
                continue
            path = os.path.join(root, name)
            rel = os.path.relpath(path, site).replace(os.sep, '/')
            if rel == '404.html' or any(fnmatch.fnmatch(rel, g) for g in excludes):
                continue
            with open(path, encoding='utf-8', errors='replace') as f:
                head = f.read(20000)  # the meta tags are in the head
            if NOINDEX.search(head) or NOINDEX2.search(head) or REFRESH.search(head):
                continue
            yield rel


def url_of(base, rel):
    if rel == 'index.html':
        return base
    if rel.endswith('/index.html'):
        rel = rel[:-len('index.html')]
    return base + rel


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument('site')
    p.add_argument('base')
    p.add_argument('--exclude', action='append', default=[])
    p.add_argument('--lastmod', help='YYYY-MM-DD, given to every page (e.g. the commit date)')
    a = p.parse_args()
    if not a.base.startswith('https://') or not a.base.endswith('/'):
        sys.exit('BASE_URL must start with https:// and end with /')
    if a.lastmod and not re.fullmatch(r'\d{4}-\d{2}-\d{2}', a.lastmod):
        sys.exit('--lastmod must be YYYY-MM-DD')
    rels = list(pages(a.site, a.exclude))
    # the site's front page first, then the rest in path order
    rels.sort(key=lambda r: (r != 'index.html', r))
    if not rels:
        sys.exit('no pages found')
    if len(rels) > LIMIT:
        sys.exit(f'{len(rels)} pages: more than one sitemap file holds ({LIMIT})')
    lm = f'<lastmod>{a.lastmod}</lastmod>' if a.lastmod else ''
    lines = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    lines += [f'  <url><loc>{escape(url_of(a.base, r))}</loc>{lm}</url>' for r in rels]
    lines.append('</urlset>')
    with open(os.path.join(a.site, 'sitemap.xml'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines) + '\n')
    print(f'sitemap.xml: {len(rels)} page(s) under {a.base}')


if __name__ == '__main__':
    main()
