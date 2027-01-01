#!/usr/bin/env bash
# Builds the SRKit site (GitHub Pages) into _site/: the front page from site/, its films from the branch assets-only, the labs from labs/, the JavaScript
# build for them and for the live calculator, the two srkit-edu diagrams in light and dark, and the documentation in _site/docs/
# (the Markdown pages in docs/, rustdoc, TypeDoc from js/srkit.d.ts, and a Python reference from the type stubs),
# and a sitemap.xml of the public pages.
# Nothing built is committed. Needs cargo, python3 and node with npx (marked and TypeDoc are fetched, pinned).
#
#     tools/build_site.sh
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf _site
mkdir -p _site/figures
cp LICENSE _site/
python3 -I tools/build_js.py --copy-to _site/srkit.js
tools/build_labs.sh _site # the front page, and the labs that it lists
cargo run -q --locked -p srkit-edu --example twin_paradox                   > _site/figures/twins-light.svg
cargo run -q --locked -p srkit-edu --example twin_paradox -- 4.2465 1.0323 dark > _site/figures/twins-dark.svg
cargo run -q --locked -p srkit-edu --example rindler_chase                  > _site/figures/chase-light.svg
cargo run -q --locked -p srkit-edu --example rindler_chase -- 1.0323 dark   > _site/figures/chase-dark.svg
# documentation
python3 -I tools/build_docs.py _site/docs
RUSTDOCFLAGS="-D warnings" cargo doc -q --workspace --no-deps --locked --exclude srkit-py
cp -R "${CARGO_TARGET_DIR:-target}/doc" _site/docs/rust
npx -y -p typescript@5.7.3 -p typedoc@0.27.9 typedoc --logLevel Warn --entryPoints js/srkit.d.ts \
  --out _site/docs/js --name "SRKit for JavaScript" --readme none --skipErrorChecking
# every picture, film and font gets an address that changes only with it, so a visitor fetches it once; nothing may change a page or a style after this
node labs/tools/pages/lasting.mjs _site
# a page's own links to files of the site must exist
check_links() { # page, the directory its relative links start from
  for f in $(grep -o '\(src\|srcset\|href\|poster\)="[^":#]*"' "$1" | sed 's/.*="\(.*\)"/\1/; s/?.*//' | sort -u); do
    case "$f" in */) f="${f}index.html" ;; esac
    [ -e "$2/$f" ] || { echo "$1: missing $2/$f" >&2; exit 1; }
  done
}
check_links _site/index.html _site
for p in _site/lab/*/index.html _site/lab/*/explained/index.html _site/embed/*/index.html; do check_links "$p" "$(dirname "$p")"; done
for p in _site/docs/*.html _site/docs/examples/*.html; do check_links "$p" "$(dirname "$p")"; done
# sitemap.xml for search engines: the landing page and the documentation, without rustdoc's source listings and
# helper pages. The robots.txt at the domain root (the TonyXTYan.github.io repo) points crawlers to it.
python3 -I tools/sitemap.py _site "${SITE_URL:-https://tonyxtyan.github.io/SRKit/}" \
  --exclude 'docs/rust/src/*' --exclude 'docs/rust/help.html' --exclude 'docs/rust/settings.html' \
  --exclude 'docs/rust/*/all.html' --lastmod "$(git log -1 --format=%cs 2>/dev/null || date -u +%F)"
# previews.json: tells an index of the account's sites that this one is public and has no branch previews.
python3 -I tools/previews_manifest.py _site --visibility public
echo "site built in _site/"
