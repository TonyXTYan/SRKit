#!/usr/bin/env bash
# Builds the labs and the front page that lists them into a folder that any static host can serve: OUT/index.html, OUT/lab/<name>/ and
# OUT/embed/<name>/. Needs node, and dist/srkit.js from tools/build_js.py. tools/build_site.sh runs it for the whole site.
#
#     tools/build_labs.sh --serve     builds SRKit for JavaScript and the labs, and shows them at http://localhost:8000. Needs Rust too.
#                                     The front page's diagrams and documentation are left out: tools/build_site.sh has all
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
python3 -I "$root/tools/verify_shared_ui.py"
out="${1:?usage: tools/build_labs.sh OUT, or --serve}"
if [[ "$out" == --serve ]]; then
  serve=1 out="$root/target/labs"
  rm -rf "$root/target/labs"
  python3 -I "$root/tools/build_js.py"
  python3 -I "$root/tools/site_assets.py" place "${SRKIT_ASSETS:-$root}" "$out"
fi
mkdir -p "$out/lab/kit" "$out/lab/parts"
out="$(cd "$out" && pwd)"
cd "$root/labs"
for f in *.js kit/*.js parts/*.js; do sed 's#"\.\./dist/srkit\.js"#"./srkit-engine.js"#' "$f" > "$out/lab/$f"; done
cp "$root/dist/srkit.js" "$out/lab/srkit-engine.js"
[[ -e "$out/srkit.js" ]] || cp "$root/dist/srkit.js" "$out/srkit.js" # for the calculator on the front page
cp "$root/LICENSE" "$out/lab/"
node tools/pages.mjs "$out"
node tools/shared_ui.mjs "$out"
printf 'labs written to %s\n' "$out"
if [[ -n "${serve:-}" ]]; then
  python3 -I "$root/tools/site_assets.py" check "$out"
  echo "open http://localhost:8000 (Ctrl-C stops it)"
  exec python3 -m http.server 8000 -d "$out"
fi
