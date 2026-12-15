// The batch cases (src/batch.rs) compiled to WebAssembly, in Node: nanoseconds per item. Run from this folder:
//     cargo build --release --lib --target wasm32-unknown-unknown && node bench_batch.js [wasm file] [label]
// Method as bench.js. Writes results/batch-<label>.json (label "wasm" by default).
'use strict';
const fs = require('fs');
const path = require('path');
const now = () => Number(process.hrtime.bigint()) / 1e9;
const median = (v) => v.slice().sort((a, b) => a - b)[v.length >> 1];
const wasmPath = process.argv[2] || path.join(__dirname, 'target/wasm32-unknown-unknown/release/srkit_bench.wasm');
const label = process.argv[3] || 'wasm';
const only = process.argv[4];
const { exports: W } = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(wasmPath)), {});
const p = W.batch_names_ptr(), len = W.batch_names_len();
const cases = new TextDecoder().decode(new Uint8Array(W.memory.buffer, p, len)).split('\n').map((l) => l.split(':'));
const results = {};
let sink = 0;
cases.forEach(([name, item], i) => {
  if (only && !name.includes(only)) return;
  const items = W.batch_items(i);
  const secs = (n) => { const t = now(); sink += W.batch_run(i, n); return now() - t; };
  let n = 1;
  for (;;) { const s = secs(n) - secs(0); if (s > 0.03 || n >= 1 << 24) break; n *= s < 0.003 ? 10 : 2; }
  const rows = [];
  for (let k = 0; k < 9; k++) { const base = median([secs(0), secs(0), secs(0)]); rows.push((secs(n) - base) * 1e9 / (n * items)); }
  const ns = median(rows);
  results[name] = Number(ns.toFixed(3));
  console.log(`${name.padEnd(28)}${ns.toFixed(2).padStart(10)} ns per ${item}`);
});
fs.mkdirSync(path.join(__dirname, 'results'), { recursive: true });
fs.writeFileSync(path.join(__dirname, `results/batch-${label}.json`), JSON.stringify({ target: label, node: process.version, ns_per_item: results }, null, 2) + '\n');
console.log(`sink ${sink > 0}`);
