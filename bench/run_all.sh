#!/usr/bin/env bash
# Build and run every benchmark three times (Python once), then summarise into results/summary.md.
#   bash run_all.sh            (Python needs gmpy2 and mpmath; set PYTHON to an interpreter that has them)
set -euo pipefail
cd "$(dirname "$0")"
cargo build --release
cargo build --release --lib --target wasm32-unknown-unknown
(cd .. && python3 -I tools/build_js.py >/dev/null)
mkdir -p results
for i in 1 2 3; do
  ./target/release/srkit-bench > /dev/null && mv results/native.json "results/native-$i.json"
  node bench.js > /dev/null && mv results/node.json "results/node-$i.json"
done
"${PYTHON:-python3}" -I bench.py > /dev/null
python3 -I summarise.py
