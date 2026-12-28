#!/usr/bin/env bash
# Builds the SRKit site (GitHub Pages) into _site/: the front page from site/ with its clips and the labs from labs/, the JavaScript
# build for them and for the live calculator, the two srkit-edu diagrams in light and dark, and the documentation in _site/docs/
# (the Markdown pages in docs/, rustdoc, TypeDoc from js/srkit.d.ts, and a Python reference from the type stubs),
# and a sitemap.xml of the public pages.
# Nothing built is committed. Needs cargo, python3 and node with npx (marked and TypeDoc are fetched, pinned).
#
#     tools/build_site.sh                 # canonical shared documentation (Pandoc + lxml)
#     tools/build_site.sh --shared-docs   # equivalent compatibility switch
set -euo pipefail
shared_docs=1
if [[ "${1:-}" == --shared-docs ]]; then shift; fi
if [[ $# != 0 ]]; then echo "usage: tools/build_site.sh [--shared-docs]" >&2; exit 2; fi
cd "$(dirname "$0")/.."
rm -rf _site
mkdir -p _site/figures
cp LICENSE _site/
python3 -I tools/site_assets.py place "${SRKIT_ASSETS:-.}" _site
python3 -I tools/build_js.py --copy-to _site/srkit.js
tools/build_labs.sh _site # the front page, and the labs that it lists
cargo run -q --locked -p srkit-edu --example twin_paradox                   > _site/figures/twins-light.svg
cargo run -q --locked -p srkit-edu --example twin_paradox -- 4.2465 1.0323 dark > _site/figures/twins-dark.svg
cargo run -q --locked -p srkit-edu --example rindler_chase                  > _site/figures/chase-light.svg
cargo run -q --locked -p srkit-edu --example rindler_chase -- 1.0323 dark   > _site/figures/chase-dark.svg
python3 -I tools/site_assets.py check _site
# documentation
if [[ "$shared_docs" == 1 ]]; then
  python3 -I tools/build_docs_shared.py _site/docs
  python3 -I tools/site-doc-nav.py _site SRKit labs/shared-ui/vendor/site-nav.mjs
else
  python3 -I tools/build_docs.py _site/docs
fi
RUSTDOCFLAGS="-D warnings" cargo doc -q --workspace --no-deps --locked --exclude srkit-py
cp -R "${CARGO_TARGET_DIR:-target}/doc" _site/docs/rust
if [[ "$shared_docs" == 1 ]]; then python3 -I tools/shared_native_site.py rust-index _site; fi
npx -y -p typescript@5.7.3 -p typedoc@0.27.9 typedoc --logLevel Warn --entryPoints js/srkit.d.ts \
  --out _site/docs/js --name "SRKit for JavaScript" --readme none --skipErrorChecking
if [[ "$shared_docs" == 1 ]]; then python3 -I tools/build_docs_shared.py --check-native _site; fi
# a page's own links to files of the site must exist
check_links() { # page, the directory its relative links start from
  for f in $(grep -o '\(src\|srcset\|href\|poster\)="[^":#]*"' "$1" | sed 's/.*="\(.*\)"/\1/; s/?.*//' | sort -u); do
    case "$f" in */) f="${f}index.html" ;; esac
    [ -e "$2/$f" ] || { echo "$1: missing $2/$f" >&2; exit 1; }
  done
}
check_links _site/index.html _site
check_links _site/showcase/index.html _site/showcase
check_links _site/library/index.html _site/library
for p in _site/lab/*/index.html _site/embed/*/index.html; do check_links "$p" "$(dirname "$p")"; done
for p in _site/docs/*.html _site/docs/examples/*.html; do check_links "$p" "$(dirname "$p")"; done
if [[ "$shared_docs" == 1 ]]; then
  for p in _site/docs/labs/*.html _site/docs/reference/*.html _site/docs/evidence/*.html; do check_links "$p" "$(dirname "$p")"; done
  python3 -I tools/shared_native_site.py check _site
fi
# sitemap.xml for search engines: the landing page and the documentation, without rustdoc's source listings and
# helper pages. The robots.txt at the domain root (the TonyXTYan.github.io repo) points crawlers to it.
python3 -I tools/sitemap.py _site "${SITE_URL:-https://tonyxtyan.github.io/SRKit/}" \
  --exclude 'docs/rust/src/*' --exclude 'docs/rust/help.html' --exclude 'docs/rust/settings.html' \
  --exclude 'docs/rust/*/all.html' --lastmod "$(git log -1 --format=%cs 2>/dev/null || date -u +%F)"
# previews.json: tells an index of the account's sites that this one is public and has no branch previews.
python3 -I tools/previews_manifest.py _site --visibility public
echo "site built in _site/"
