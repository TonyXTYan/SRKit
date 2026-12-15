#!/usr/bin/env bash
# Everything that must pass before a change is committed.
#     tools/check_all.sh    format, lint, tests, the JavaScript build and its tests
# Run from anywhere. Needs the pinned Rust toolchain, Python 3 and Node.
# The Navigator's checks moved with it to TonyXTYan/demo_SRKit_Navigator (tools/check.sh there).
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
step() { printf '\n== %s\n' "$*"; }

cd "$root"
step "format";            cargo fmt --all -- --check
step "lint";              cargo clippy --workspace --all-targets --locked -- -D warnings
step "tests";             cargo test --workspace --locked 2>&1 | grep -E '^test result|FAILED|panicked|error' | awk '/^test result/ { p += $4; f += $6 } !/^test result: ok/ { print } END { print p " passed, " f " failed"; if (f > 0) exit 1 }'
step "JavaScript build";  python3 -I tools/build_js.py
step "binding tests";     node --expose-gc tools/test_js.js
step "native and wasm32 agree to the bit"; node tools/bits.js

printf '\nall checks passed\n'
