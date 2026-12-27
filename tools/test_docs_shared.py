"""Exercise native shared docs entry point, immutable source, and route safeguards."""
from __future__ import annotations

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from threading import Thread
from urllib.request import urlopen
from lxml import html

ROOT = Path(__file__).resolve().parents[1]
COMMAND = [sys.executable, "-I", str(ROOT / "tools/build_docs_shared.py")]


def main():
    revision = subprocess.check_output(["git", "-C", str(ROOT), "rev-parse", "HEAD"], text=True).strip()
    with tempfile.TemporaryDirectory(prefix="srkit-native-entry-") as tmp:
        site = Path(tmp) / "SRKit"
        dest = site / "docs"
        subprocess.run([*COMMAND, str(dest)], check=True)
        manifest = json.loads((dest / "agent-index.json").read_text())
        assert (manifest["revision"], manifest["kit"], manifest["prefix"]) == (revision, "SRKit", "/SRKit/")
        assert not manifest["preview_native_links"]
        provenance = json.loads((dest / "compiler-provenance.json").read_text())
        assert provenance == dict(schema_version=1,
                                  compiler_repository="TonyXTYan/TonyXTYan.github.io",
                                  compiler_revision="35975385c1c12a4c01c2fc4638b1da0c60c6327b",
                                  source_revision=revision, kit="SRKit")
        assert len(manifest["pages"]) == 41
        assert sum(page["mathml_count"] for page in manifest["pages"]) == 312
        assert len([page for page in manifest["pages"] if page.get("source_anchor")]) == 25
        assert len(manifest["native_dependencies"]) == 25
        # The source copy is byte-exact, not a second Markdown authoring surface.
        authored = subprocess.check_output(["git", "-C", str(ROOT), "show", f"{revision}:docs/labs.md"])
        assert (dest / "source/docs/labs.md").read_bytes() == authored
        legacy = next(page for page in manifest["pages"] if page["human_route"] == "/SRKit/docs/labs.html")
        assert "twins" in legacy["anchor_aliases"]
        assert "use-one" in legacy["anchor_aliases"]
        twins = legacy["anchor_aliases"]["twins"].split("#", 1)[0]
        with ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=tmp)) as server:
            worker = Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                for route in ["/SRKit/docs/index.html", "/SRKit/docs/labs.html", twins,
                              "/SRKit/docs/conventions.html", "/SRKit/docs/python.html",
                              "/SRKit/docs/examples/05-kerr-clocks.html"]:
                    with urlopen(f"http://127.0.0.1:{server.server_port}{route}") as response:
                        assert response.status == 200
                        page = html.fromstring(response.read())
                        assert len(page.xpath('//nav[@aria-label="Documentation"]')) == 1
                        assert page.xpath('//main/article')
            finally:
                server.shutdown()
        # Rebuilding in-place cannot overwrite an existing guide or API tree.
        data = (dest / "agent-index.json").read_bytes()
        result = subprocess.run([*COMMAND, str(dest)], capture_output=True, text=True)
        assert result.returncode and "must be empty" in result.stderr
        assert (dest / "agent-index.json").read_bytes() == data
        result = subprocess.run([*COMMAND, "--check-native", str(site)], capture_output=True, text=True)
        assert result.returncode and "Native site dependencies missing" in result.stderr
        assert "docs/rust/srkit_core/index.html" in result.stderr and "docs/js/index.html" in result.stderr
    print(f"Native shared docs entry: {len(manifest['pages'])} pages, 312 MathML expressions, "
          "25 lab chapters/delegated routes; HTTP, exact provenance and refusal tests passed")


if __name__ == "__main__":
    main()
