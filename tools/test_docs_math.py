"""Check the native Markdown/MathML entry point; run with python3 -I tools/test_docs_math.py."""
import functools
import http.server
import pathlib
import re
import subprocess
import sys
import tempfile
import threading
import urllib.request
from html.parser import HTMLParser

ROOT = pathlib.Path(__file__).resolve().parents[1]


class Page(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.ids, self.math, self.display = set(), 0, 0
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if 'id' in attrs:
            self.ids.add(attrs['id'])
        if tag == 'merror':
            raise AssertionError("invalid TeX output")
        if tag == 'math':
            self.math += 1
            self.display += attrs.get('display') == 'block'


def main():
    render = ROOT / 'tools' / 'render_docs.cjs'
    command = ['npx', '-y', '-p', 'marked@15.0.12', '-p', 'temml@0.11.0', 'node', str(render)]
    fixture = "Inline $x^2$ and $`1\\,\\mathrm{m}`$, escaped \\$ and `$literal$`.\n\n$$\n\\frac{a}{b}\n$$\n\n```math\na\\\\ b\n```\n\n| value |\n|---|\n| $x_1$ |\n\n```js\nconst x = '$literal$';\n```\n"
    html = subprocess.run(command, input=fixture, text=True, check=True, capture_output=True).stdout
    page = Page(html)
    assert page.math == 5 and page.display == 2
    assert '<code>$literal$</code>' in html and 'const x = &#39;$literal$&#39;;' in html
    assert '<table>' in html
    with tempfile.TemporaryDirectory() as tmp:
        dest = pathlib.Path(tmp) / 'SRKit' / 'docs'
        subprocess.run([sys.executable, '-I', str(ROOT/'tools/build_docs.py'), str(dest)], check=True)
        total = 0
        pages = sorted(dest.rglob('*.html'))
        for f in pages:
            page = Page(f.read_text())
            md = ROOT / 'docs' / f.relative_to(dest).with_suffix('.md')
            if md.exists():
                source = md.read_text()
                # Explicit anchors must survive unchanged; code-fenced samples are not anchors.
                blocks = re.findall(r'^```math\n[\s\S]*?\n```$', source, re.M)
                prose = re.sub(r'```[^\n]*\n[\s\S]*?\n```', '', source)
                assert set(re.findall(r'<a id="([^"]+)">', prose)) <= page.ids, f
                # The authored equations must all render (no dropped dollars or misparsed tables).
                quoted = re.findall(r'\$`[^`\n]+`\$', prose)
                prose = re.sub(r'\$`[^`\n]+`\$|`[^`\n]*`', '', prose)
                displays = blocks + re.findall(r'^\$\$\n([\s\S]*?)\n\$\$$', prose, re.M)
                remaining = re.sub(r'^\$\$\n([\s\S]*?)\n\$\$$', '', prose, flags=re.M)
                inlines = quoted + re.findall(r'(?<!\\)\$([^$\n]+)\$', remaining)
                assert (page.math, page.display) == (len(displays)+len(inlines), len(displays)), (f, page.math, len(inlines), len(displays))
            total += page.math
        assert len(pages) == 12
        handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=tmp)
        with http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                for route in ['index.html', 'labs.html', 'conventions.html', 'examples/05-kerr-clocks.html', 'python.html']:
                    url = f'http://127.0.0.1:{server.server_port}/SRKit/docs/{route}'
                    with urllib.request.urlopen(url) as response:
                        assert response.status == 200
                        assert '<main' in response.read().decode()
            finally:
                server.shutdown()
        print(f'{len(pages)} native pages, {total} MathML expressions; fixture, anchors and HTTP routes pass')


if __name__ == '__main__':
    main()
