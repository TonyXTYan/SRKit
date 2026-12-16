// Runs the WebAssembly cases in a worker (so the page stays responsive): the scaling cases of src/scale.rs at
// growing sizes, the batch cases of src/batch.rs and the exact-clock cases of src/lib.rs, for one build
// (plain or simd128). Method as the native runners: the time of r rounds minus a run of none, over r; the median of
// nine batches of about 30 ms, or of three single passes when one pass is over 0.3 s. Before each size step it asks
// the server for the system state (/sysmon) and stops if that is risky; a step whose estimated pass time (from the
// step before) is over the budget is skipped.
'use strict';
const now = () => performance.now() / 1e3;
const median = (v) => v.slice().sort((a, b) => a - b)[v.length >> 1];

self.onmessage = async ({ data: cfg }) => {
  const out = { build: cfg.build, crossOriginIsolated: self.crossOriginIsolated, scale: [], batch: {}, clocks: {} };
  const log = (s) => self.postMessage({ log: `[${cfg.build}] ${s}` });
  const mod = await WebAssembly.compileStreaming(fetch(`/wasm/${cfg.build}.wasm`));
  const { exports: W } = await WebAssembly.instantiate(mod, {});
  const text = (p, l) => new TextDecoder().decode(new Uint8Array(W.memory.buffer, p, l));
  let sink = 0;

  // ---- scaling cases ----
  const sp = W.scale_names_ptr(), sl = W.scale_names_len();
  const cases = text(sp, sl).split('\n').map((l) => l.split(':'));
  const sizes = cfg.sizes || [10, 100, 1000, 10000, 100000, 1000000];
  for (let c = 0; c < cases.length; c++) {
    const [name, item] = cases[c];
    if (name.endsWith('_mt')) continue; // no threads in this build
    if (cfg.only && !cfg.only.split('|').some((f) => name.includes(f))) continue;
    let last = null;
    for (const n of sizes) {
      const items = item === 'pair' ? (n * (n - 1)) / 2 : n;
      if (last) {
        const est = (last.pass * items) / last.items;
        if (est > cfg.budget) { out.scale.push({ case: name, n, skipped: `estimated ${est.toFixed(1)} s a pass > budget ${cfg.budget} s` }); log(`${name} ${n} skipped (est ${est.toFixed(1)} s)`); break; }
      }
      const sys = await (await fetch('/sysmon')).json();
      if (sys.risky) { out.scale.push({ case: name, n, stopped: sys }); log(`stopped: ${JSON.stringify(sys)}`); self.postMessage({ done: out }); return; }
      const secs = (r) => { const t = now(); sink += W.scale_run(c, n, r); return now() - t; };
      secs(0); // prepare inputs
      let pass;
      const one = secs(1);
      if (one > 0.3) pass = median([secs(1), secs(1), secs(1)]);
      else {
        let r = 1;
        for (;;) { const s = secs(r) - secs(0); if (s > 0.03 || r >= 1 << 24) break; r *= s < 0.003 ? 10 : 2; }
        const rows = [];
        for (let k = 0; k < 9; k++) { const base = median([secs(0), secs(0), secs(0)]); rows.push((secs(r) - base) / r); }
        pass = median(rows);
      }
      const row = { epoch_end: Date.now() / 1e3, case: name, n, item, ns_per_item: (pass * 1e9) / items, ms_per_pass: pass * 1e3, wasm_memory_mb: W.memory.buffer.byteLength / 1048576, system_before: sys };
      out.scale.push(row);
      log(`${name.padEnd(14)} ${String(n).padStart(8)} ${row.ns_per_item.toFixed(3).padStart(10)} ns/${item}  ${row.ms_per_pass.toFixed(4)} ms/pass  mem ${row.wasm_memory_mb.toFixed(0)} MB`);
      last = { pass, items };
    }
    W.scale_release();
  }

  // ---- the batch cases (src/batch.rs, as BATCH.md's table) ----
  if (cfg.batch !== false) {
    const bp = W.batch_names_ptr(), bl = W.batch_names_len();
    text(bp, bl).split('\n').map((l) => l.split(':')).forEach(([name], i) => {
      const items = W.batch_items(i);
      const secs = (n) => { const t = now(); sink += W.batch_run(i, n); return now() - t; };
      let n = 1;
      for (;;) { const s = secs(n) - secs(0); if (s > 0.03 || n >= 1 << 24) break; n *= s < 0.003 ? 10 : 2; }
      const rows = [];
      for (let k = 0; k < 9; k++) { const base = median([secs(0), secs(0), secs(0)]); rows.push(((secs(n) - base) * 1e9) / (n * items)); }
      out.batch[name] = median(rows);
      log(`batch ${name} ${out.batch[name].toFixed(2)} ns`);
    });
  }

  // ---- the exact-clock cases (src/lib.rs) ----
  if (cfg.clocks !== false) {
    const np = W.bench_names_ptr(), nl = W.bench_names_len();
    text(np, nl).split('\n').forEach((name, i) => {
      const secs = (n) => { const t = now(); sink += W.bench_run(i, n); return now() - t; };
      let n = 1000;
      for (;;) { const s = secs(n) - secs(0); if (s > 0.03 || n >= 1 << 28) break; n *= s < 0.003 ? 10 : 2; }
      const rows = [];
      for (let k = 0; k < 9; k++) { const base = median([secs(0), secs(0), secs(0)]); rows.push(((secs(n) - base) * 1e9) / n); }
      out.clocks[name] = median(rows);
      log(`clock ${name} ${out.clocks[name].toFixed(2)} ns`);
    });
  }
  out.sink = sink > 0;
  self.postMessage({ done: out });
};
