"""Build srkit-views.js: the Relativistic Navigator's panels as components for other pages.

Usage: python3 -I build_views.py <navigator.src.html> <stars.json> <out.js>

Joins, in one script: SRKit's engine and the Navigator's adapter (srkit-backend.js, from build_srkit.py), the page's
styles and markup and the star table (as data), the page logic (navigator-core.js) and views.js, which mounts one
panel in a shadow root. The result is one file with no other downloads, like the page itself.
"""
import json
import os
import re
import sys

src, data, out = sys.argv[1:4]
here = os.path.dirname(os.path.abspath(src))
read = lambda name: open(os.path.join(here, name), encoding='utf-8').read()
page = open(src, encoding='utf-8').read()
style = re.search(r'<style>\n(.*?)</style>\n', page, re.S)
markup = re.search(r'</style>\n(.*?)<script type="application/json" id="stars">', page, re.S)
assert style and markup, 'the page source has its styles, then its markup, then the star table'
backend, core, views = read('srkit-backend.js'), read('navigator-core.js'), read('views.js')
version = re.search(r'^version = "([^"]+)"', open(os.path.join(here, '..', '..', 'Cargo.toml'), encoding='utf-8').read(), re.M).group(1)
stars = open(data, encoding='utf-8').read().strip()
json.loads(stars)
assert core.count('/*BUILD_INFO*/null') == 1
core = core.replace('/*BUILD_INFO*/null', 'null')
head = ('/* srkit-views.js: the Relativistic Navigator\'s panels as components. Built by navigator/src/build_views.py in\n'
        '   the SRKit repository; do not edit. Code: MIT (see LICENSE).\n'
        '   The star table embedded here is not under MIT but the Open Database License (ODbL) 1.0; see navigator/STAR-DATA.md.\n'
        '   Contains information from the SIMBAD database, operated at CDS, Strasbourg, France, which is made available under\n'
        '   the ODbL. Proper names from the IAU Catalog of Star Names (IAU Working Group on Star Names). */\n')
page_data = ('(function (root) {\n  root.SRKitViewsPage = Object.freeze({ version: ' + json.dumps(version)
             + ',\n    css: ' + json.dumps(style.group(1)) + ',\n    html: ' + json.dumps(markup.group(1))
             + ',\n    stars: ' + json.dumps(stars) + ' });\n})(typeof window !== \'undefined\' ? window : globalThis);\n')
js = head + backend + '\n' + page_data + core + views
open(out, 'w', encoding='utf-8').write(js)
print(f'{out}: {len(js) / 1e6:.2f} MB (SRKit {version})')
