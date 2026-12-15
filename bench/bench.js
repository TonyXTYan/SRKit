// SRKit benchmarks in Node: the same Rust cases compiled to WebAssembly (src/lib.rs), the same steps in plain
// JavaScript (BigInt and Number), and SRKit's own JavaScript API, boundary included. Run from this folder:
//     cargo build --release --lib --target wasm32-unknown-unknown && node bench.js
// Method as the native runner: per case, the time of n rounds minus a run of none, over n; the median of nine
// batches, n sized so that a batch takes about 30 ms. Writes results/node.json.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const now = () => Number(process.hrtime.bigint()) / 1e9;
const median = (v) => v.slice().sort((a, b) => a - b)[v.length >> 1];
function timeCase(f) {
  const secs = (n) => { const t = now(); f(n); return now() - t; };
  let n = 1000;
  for (;;) {
    const s = secs(n) - secs(0);
    if (s > 0.03 || n >= 1 << 28) break;
    n *= s < 0.003 ? 10 : 2;
  }
  const rows = [];
  for (let i = 0; i < 9; i++) {
    const base = median([secs(0), secs(0), secs(0)]);
    rows.push((secs(n) - base) * 1e9 / n);
  }
  return median(rows);
}

const results = {};
function report(name, ns) {
  results[name] = Number(ns.toFixed(3));
  console.log(`${name.padEnd(28)}${ns.toFixed(2).padStart(10)} ns   ${(1e9 / ns).toFixed(0).padStart(14)} per second`);
}

// ---- the Rust cases, in WebAssembly ----
const wasmPath = path.join(__dirname, 'target/wasm32-unknown-unknown/release/srkit_bench.wasm');
const { exports: W } = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(wasmPath)), {});
const namePtr = W.bench_names_ptr(), nameLen = W.bench_names_len();   // calls first: they may grow memory
const names = new TextDecoder().decode(new Uint8Array(W.memory.buffer, namePtr, nameLen)).split('\n');
let sink = 0;
names.forEach((name, i) => report('wasm ' + name, timeCase((n) => { sink += W.bench_run(i, n); })));

// ---- the same clock steps in plain JavaScript ----
const epochText = '31557600' + '0'.repeat(103);           // 10^100 years in milliseconds
const C = 299792458n;
{
  const epoch = BigInt(epochText), later = epoch + 123456789n, tick = 1n;
  const arrival = epoch + 134009375246n;                    // the first-arrival tick, as SRKit finds it (checked below)
  const [x, y, z] = [40175000000000000n, -3000000000n, 77n];
  const arrived = (em, nowT) => {
    if (nowT < em) return false;
    const lhs = (nowT - em) * C;
    return lhs * lhs >= (x * x + y * y + z * z) * 1000000n;
  };
  if (!arrived(epoch, arrival) || arrived(epoch, arrival - 1n)) throw new Error('JS BigInt arrival tick is off');
  // operands alternate between two values so that the JIT cannot hoist the work out of the loop
  const E = [epoch, epoch + 2n], L = [later, later + 2n], A = [arrival, arrival + 2n];
  report('js add/bigint', timeCase((n) => { let t = epoch; for (let i = 0; i < n; i++) t += tick; sink += Number(t & 1n); }));
  report('js sub/bigint', timeCase((n) => { let s = 0n; for (let i = 0; i < n; i++) s ^= L[i & 1] - E[i & 1]; sink += Number(s & 1n); }));
  report('js cmp/bigint', timeCase((n) => { let s = 0; for (let i = 0; i < n; i++) s += L[i & 1] > E[(i >> 1) & 1] ? 1 : 0; sink += s; }));
  report('js arrived/bigint', timeCase((n) => { let s = 0; for (let i = 0; i < n; i++) s += arrived(E[i & 1], A[i & 1]) ? 1 : 0; sink += s; }));
}
{
  const epoch = Number(epochText), later = epoch + 123456789, arrival = epoch + 134009375246;
  const [x, y, z] = [4.0175e16, -3e9, 77], cms = 299792.458;
  const E = [epoch, epoch * (1 + 2 ** -50)], L = [later, later * (1 + 2 ** -50)], A = [arrival, arrival * (1 + 2 ** -50)];
  const X = [[x, y, z], [x * 1.0000001, y, z]];
  report('js add/f64', timeCase((n) => { let t = epoch; for (let i = 0; i < n; i++) t += 1; sink += t; }));
  report('js sub/f64', timeCase((n) => { let s = 0; for (let i = 0; i < n; i++) s += L[i & 1] - E[i & 1]; sink += s; }));
  report('js cmp/f64', timeCase((n) => { let s = 0; for (let i = 0; i < n; i++) s += L[i & 1] > E[(i >> 1) & 1] ? 1 : 0; sink += s; }));
  report('js arrived/f64', timeCase((n) => { let s = 0; for (let i = 0; i < n; i++) { const d = X[i & 1]; s += (A[i & 1] - E[i & 1]) * cms >= Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) ? 1 : 0; } sink += s; }));
}

// ---- SRKit's JavaScript API, as a page calls it (crossing into the module on every call) ----
const SRKit = require('../dist/srkit.js');
{
  const w = [0.6, -0.4, 0.5];
  const dirs = [];
  for (let i = 0; i < 1024; i++) {
    const zz = Math.cos(i * 2.399963), r = Math.sqrt(1 - zz * zz);
    dirs.push([r * Math.cos(i * 0.7), r * Math.sin(i * 0.7), zz]);
  }
  report('api optics.aberrate', timeCase((n) => { for (let i = 0; i < n; i++) sink += SRKit.optics.aberrate(w, dirs[i & 1023]).D; }));
  // one call per frame for a 1,024-vertex ship: ns per vertex
  const xis = new Float64Array(3 * 1024);
  for (let i = 0; i < 1024; i++) { xis[3 * i] = 20 * ((i * 0.618) % 1 - 0.5); xis[3 * i + 1] = 3 * ((i * 0.414) % 1 - 0.5); xis[3 * i + 2] = 3 * ((i * 0.732) % 1 - 0.5); }
  const bodies = {
    inertial: { kind: 'inertial', t0: 0, X0: [400, 30, 0], w: [-0.9, 0.2, 0], q: [1, 0, 0, 0] },
    born: SRKit.body.bornFromRest(0, [400, 30, 0], [1, 0, 0], 1e-3, Infinity, [1, 0, 0, 0]),
  };
  for (const [k, b] of Object.entries(bodies)) {
    const out = SRKit.body.seenBatch(b, xis, 1500, [0, 0, 0]);
    if (!(out.length === 8 * 1024 && Number.isFinite(out[0]))) throw new Error('seenBatch ' + k);
    report(`api body.seenBatch ${k} (per vertex)`, timeCase((calls) => {
      for (let i = 0; i < calls; i++) sink += SRKit.body.seenBatch(b, xis, 1500, [0, 0, 0])[0];
    }) / 1024);
  }
}

{
  // the exact check through the JavaScript API: times cross the boundary as decimal text
  const em = epochText, at = (BigInt(epochText) + 134009375246n).toString(), d = [40175000000000000, -3000000000, 77];
  if (!SRKit.time.arrived(em, at, d)) throw new Error('api time.arrived');
  report('api time.arrived (decimal text in)', timeCase((n) => { let s = 0; for (let i = 0; i < n; i++) s += SRKit.time.arrived(em, at, d) ? 1 : 0; sink += s; }));
}

const cpu = os.cpus()[0] ? os.cpus()[0].model : 'unknown';
fs.mkdirSync(path.join(__dirname, 'results'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'results/node.json'), JSON.stringify({
  target: 'node', node: process.version, cpu, srkit_module_sha256: SRKit.info.sha256, ns_per_op: results,
}, null, 2) + '\n');
console.log(`node ${process.version}, ${cpu}; sink ${sink > 0}`);
