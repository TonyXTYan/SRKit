#!/usr/bin/env bash
# Builds the SRKit site (GitHub Pages) into _site/: the hand-written landing page in site/, the JavaScript build
# for its live calculator, and the two srkit-edu diagrams in light and dark. Nothing built is committed.
#
#     tools/build_site.sh
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf _site
mkdir -p _site/figures
cp site/index.html _site/
cp LICENSE _site/
python3 -I tools/build_js.py --copy-to _site/srkit.js
cargo run -q --locked -p srkit-edu --example twin_paradox                   > _site/figures/twins-light.svg
cargo run -q --locked -p srkit-edu --example twin_paradox -- 4.2465 1.0323 dark > _site/figures/twins-dark.svg
cargo run -q --locked -p srkit-edu --example rindler_chase                  > _site/figures/chase-light.svg
cargo run -q --locked -p srkit-edu --example rindler_chase -- 1.0323 dark   > _site/figures/chase-dark.svg
# a page's own links to files of the site must exist
for f in $(grep -o '\(src\|srcset\|href\)="[^":#]*"' site/index.html | sed 's/.*="\(.*\)"/\1/' | sort -u); do
  [ -e "_site/$f" ] || { echo "missing in _site: $f" >&2; exit 1; }
done
echo "site built in _site/"
