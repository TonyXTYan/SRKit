// Round 15: one worker of the CPU side. It holds the same scene as the page (src/arrive.rs, built from the same
// parameters) and settles arrivals exactly with SRKit's integer check.
//   {cmd: 'setup', build, n, seed, radius, span, beta, hz}            -> {ready, events_ms}
//   {cmd: 'settle', f, idx: Uint32Array, work, check}                 -> {inside, ms, list?}  (list: indices inside frame f)
//   {cmd: 'scan', f, a, b, work}                                      -> {inside, ms}         (no GPU filter: events [a, b))
//   {cmd: 'due', f}                                                   -> {list}               (the exact list for frame f)
'use strict';
let W = null, cap = 0;
const now = () => performance.now();
function room(n) { if (n > cap) { cap = Math.max(n, 2 * cap, 1024); W.arr_buf(cap); } }
self.onmessage = async ({ data: m }) => {
  if (m.cmd === 'setup') {
    const mod = await WebAssembly.compileStreaming(fetch(`/wasm/${m.build}.wasm`));
    W = (await WebAssembly.instantiate(mod, {})).exports;
    const t = now(); W.arr_setup(m.n, m.seed, m.radius, m.span, m.beta, m.hz); room(65536);
    self.postMessage({ ready: true, events_ms: now() - t });
  } else if (m.cmd === 'settle') {
    const t = now(); const k = m.idx.length; room(k);
    new Uint32Array(W.memory.buffer, W.arr_buf(cap), k).set(m.idx);
    const inside = W.arr_settle(k, m.f, m.work);
    const ms = now() - t; let list;
    if (m.check) {
      const out = new Float64Array(W.memory.buffer, W.arr_out_ptr(), k), lo = W.arr_bound(m.f), hi = W.arr_bound(m.f + 1);
      list = []; for (let i = 0; i < k; i++) if (out[i] >= lo && out[i] < hi) list.push(m.idx[i]);
    }
    self.postMessage({ inside, ms, list });
  } else if (m.cmd === 'scan') {
    const t = now(); const inside = W.arr_scan(m.a, m.b, m.f, m.work); self.postMessage({ inside, ms: now() - t });
  } else if (m.cmd === 'due') {
    room(65536); const c = W.arr_due(m.f);
    self.postMessage({ list: Array.from(new Uint32Array(W.memory.buffer, W.arr_buf(cap), Math.min(c, cap))), count: c });
  }
};
