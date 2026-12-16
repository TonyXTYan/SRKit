// Round 9: one leapfrog step per frame with nothing read back (as gpu/nbody_gpu.swift's fbo / fqo): the tree build
// (+ quadrupoles), the walk and a kick-drift pass in one submission. GPU time from timestamp queries (the first pass's
// start to the last pass's end), wall time around the submission. Every timed frame starts from the same state, reset
// by GPU copies at the start of the same submission, before the first timestamp.
// Address: frame.html?label=r9-frame-chrome&sizes=10000,100000,1000000&methods=fbo0.7,fqo0.8&qpasses=32&sg=1
import { makeTreePipelines, makeTree, leafFrom } from './gputree.js';
const q = new URLSearchParams(location.search);
const label = q.get('label') || 'frame', sizes = (q.get('sizes') || '10000,100000,300000,1000000').split(',').map(Number);
const methods = (q.get('methods') || 'fbo0.7,fqo0.8').split(','), qpasses = Number(q.get('qpasses') || 64);
// ?loop=S: instead of timed single frames, run S seconds of frames from requestAnimationFrame with no reset (softening
// ?eps=, default 0.1), one frame in flight at most; GPU time of each frame by timestamps, read back without stalling.
// ?driver=timer: a 1 ms timer instead of requestAnimationFrame (for a hidden page, where animation frames do not run)
const nextTick = q.get('driver') === 'timer' ? (f) => setTimeout(f, 1) : (f) => requestAnimationFrame(f);
const loopS = Number(q.get('loop') || 0), eps = Number(q.get('eps') || (q.get('loop') ? 0.1 : 0));
const logEl = document.getElementById('log');
const log = (s) => { logEl.textContent += s + '\n'; console.log(s); };
const now = () => performance.now();
const median = (v) => v.slice().sort((a, b) => a - b)[v.length >> 1];
const result = { label, userAgent: navigator.userAgent, rows: [], hidden: document.hidden };
document.addEventListener('visibilitychange', () => { if (document.hidden) result.hidden = true; });
const KICK = `struct ND { n: u32, dt: f32, a: u32, b: u32 };
@group(0) @binding(0) var<storage, read_write> pm: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> vel: array<vec4f>;
@group(0) @binding(2) var<storage, read> acc: array<vec4f>;
@group(0) @binding(3) var<storage, read> vals: array<u32>;
@group(0) @binding(4) var<uniform> nd: ND;
@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) g: vec3u) {
  let k = g.x; if (k >= nd.n) { return; }
  let j = vals[k];
  let v = vel[j].xyz + acc[k].xyz * nd.dt;
  vel[j] = vec4f(v, 0.0);
  pm[j] = vec4f(pm[j].xyz + v * nd.dt, pm[j].w);
}`;
function uniform(count, seed) {
  let s = BigInt.asUintN(64, BigInt(seed)); const out = new Float64Array(count);
  for (let i = 0; i < count; i++) { s ^= BigInt.asUintN(64, s << 13n); s ^= s >> 7n; s ^= BigInt.asUintN(64, s << 17n); out[i] = Number(s >> 11n) / 2 ** 53; }
  return out;
}
(async () => {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  const ai = adapter.info || {};
  const useSg = adapter.features.has('subgroups') && ai.subgroupMinSize === 32 && ai.subgroupMaxSize === 32 && q.get('sg') !== '0';
  const ts = adapter.features.has('timestamp-query');
  const device = await adapter.requestDevice({ requiredFeatures: [...(ts ? ['timestamp-query'] : []), ...(useSg ? ['subgroups'] : [])],
    requiredLimits: { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxBufferSize: adapter.limits.maxBufferSize } });
  Object.assign(result, { timestamp_query: ts, subgroup_sort: useSg, qpasses });
  device.lost.then((info) => { result.device_lost = `${info.reason}: ${info.message}`; log(`DEVICE LOST ${result.device_lost}`); });
  device.addEventListener('uncapturederror', (e) => { (result.gpu_errors ||= []).push(String(e.error.message)); log(`GPU ERROR ${e.error.message}`); });
  log(`${navigator.userAgent}\ntimestamp-query ${ts}, subgroup sort ${useSg}, quadrupole passes ${qpasses}`);
  const S = GPUBufferUsage, P = makeTreePipelines(device, { subgroups: useSg, leaf: leafFrom(q.get('leaf')) });
  result.leaf = P.leaf;
  const kick = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: KICK }), entryPoint: 'main' } });
  const qs = ts ? device.createQuerySet({ type: 'timestamp', count: 2 }) : null;
  const qb = ts ? device.createBuffer({ size: 16, usage: S.QUERY_RESOLVE | S.COPY_SRC }) : null;
  const read = async (buf, size) => {
    const rb = device.createBuffer({ size, usage: S.MAP_READ | S.COPY_DST }); const enc = device.createCommandEncoder();
    enc.copyBufferToBuffer(buf, 0, rb, 0, size); device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ); const out = rb.getMappedRange().slice(0); rb.unmap(); rb.destroy(); return out;
  };
  for (const method of methods) for (const n of sizes) {
    const quad = method.startsWith('fqo'), theta = method.length === 3 ? 0.5 : Number(method.slice(3));
    const rad = Math.cbrt(n), u = uniform(6 * n, BigInt.asUintN(64, 0x0123456789ABCDEFn ^ BigInt(n)));
    const pm = new Float32Array(4 * n); let c = [0, 0, 0], mt = 0; const x = new Float64Array(3 * n), m = new Float64Array(n);
    for (let i = 0; i < n; i++) { m[i] = 1 + 0.5 * u[6 * i]; for (let a = 0; a < 3; a++) { x[3 * i + a] = (2 * u[6 * i + 1 + a] - 1) * rad; c[a] += m[i] * x[3 * i + a]; } mt += m[i]; }
    c = c.map((v) => v / mt);
    for (let i = 0; i < n; i++) pm.set([x[3 * i] - c[0], x[3 * i + 1] - c[1], x[3 * i + 2] - c[2], m[i]], 4 * i);
    const pristine = device.createBuffer({ size: 16 * n, usage: S.STORAGE | S.COPY_SRC | S.COPY_DST }); device.queue.writeBuffer(pristine, 0, pm);
    const inB = device.createBuffer({ size: 16 * n, usage: S.STORAGE | S.COPY_DST | S.COPY_SRC });
    const accB = device.createBuffer({ size: 16 * n, usage: S.STORAGE | S.COPY_SRC });
    const velB = device.createBuffer({ size: 16 * n, usage: S.STORAGE | S.COPY_DST | S.COPY_SRC });
    const T = makeTree(device, P, n, inB, accB, { quad, quadPasses: qpasses });
    const ub = device.createBuffer({ size: 16, usage: S.UNIFORM | S.COPY_DST }); const w = new ArrayBuffer(16);
    new Uint32Array(w, 0, 1)[0] = n; new Float32Array(w, 4, 1)[0] = 1e-3; device.queue.writeBuffer(ub, 0, w);
    const kg = device.createBindGroup({ layout: kick.getBindGroupLayout(0), entries: [inB, velB, accB, T.valsA, ub].map((buffer, binding) => ({ binding, resource: { buffer } })) });
    const build = (quad ? ['keys', 'sort', 'sums', 'nodes', 'quad', 'relink'] : ['keys', 'sort', 'sums', 'nodes', 'relink']).flatMap((st) => T.stages[st]);
    const walk = T.walk(theta, eps);
    async function frame(withTs, reset = true) {
      const enc = device.createCommandEncoder();
      if (reset) { enc.copyBufferToBuffer(pristine, 0, inB, 0, 16 * n); enc.clearBuffer(velB); }
      let cp = enc.beginComputePass(withTs ? { timestampWrites: { querySet: qs, beginningOfPassWriteIndex: 0 } } : undefined);
      for (const ps of build) { cp.setPipeline(ps.p); cp.setBindGroup(0, ps.g); (ps.ind ? cp.dispatchWorkgroupsIndirect(ps.ind, ps.off) : cp.dispatchWorkgroups(...ps.wg)); }
      cp.end();
      for (const ps of walk) { cp = enc.beginComputePass(); cp.setPipeline(ps.p); cp.setBindGroup(0, ps.g); (ps.ind ? cp.dispatchWorkgroupsIndirect(ps.ind, ps.off) : cp.dispatchWorkgroups(...ps.wg)); cp.end(); }
      cp = enc.beginComputePass(withTs ? { timestampWrites: { querySet: qs, endOfPassWriteIndex: 1 } } : undefined);
      cp.setPipeline(kick); cp.setBindGroup(0, kg); cp.dispatchWorkgroups(Math.ceil(n / 256)); cp.end();
      if (withTs) enc.resolveQuerySet(qs, 0, 2, qb, 0);
      const t0 = now(); device.queue.submit([enc.finish()]); await device.queue.onSubmittedWorkDone(); const wall = now() - t0;
      let gpu = null; if (withTs) { const t = new BigInt64Array(await read(qb, 16)); gpu = Number(t[1] - t[0]) / 1e6; }
      return { wall, gpu };
    }
    if (loopS > 0) {
      await frame(false, true);   // the starting state, then frames with no reset
      const windows = []; let win = { t0: Date.now() / 1e3, gpu: [], gaps: [], skipped: 0 }; let busy = false, last = now();
      await new Promise((resolve) => {
        const t0 = now();
        const tick = () => {
          const t = now(); win.gaps.push(t - last); last = t;
          if (t - t0 > 1000 * loopS) { windows.push(win); resolve(); return; }
          if (Date.now() / 1e3 - win.t0 >= 10) { windows.push(win); win = { t0: Date.now() / 1e3, gpu: [], gaps: [], skipped: 0 }; }
          if (busy) { win.skipped++; nextTick(tick); return; }
          busy = true;
          const w = win;
          frame(true, false).then((r) => { w.gpu.push(r.gpu); busy = false; });
          nextTick(tick);
        };
        nextTick(tick);
      });
      while (busy) await new Promise((r) => setTimeout(r, 5));   // let the frame in flight finish before freeing
      const pct = (v, p) => { const a = v.slice().sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : null; };
      const row = { method, n, theta, quad, eps, loop_s: loopS, hidden: document.hidden,
        windows: windows.map((w) => ({ t0: w.t0, frames: w.gpu.length, skipped: w.skipped, gpu_ms_median: pct(w.gpu, 0.5), gpu_ms_p95: pct(w.gpu, 0.95), raf_gap_ms_median: pct(w.gaps, 0.5) })) };
      result.rows.push(row); log(JSON.stringify(row));
      for (const b of [pristine, inB, accB, velB, ub]) b.destroy(); T.destroy();
      await fetch(`/result?name=${label}`, { method: 'POST', body: JSON.stringify(result) });
      continue;
    }
    const rs = q.get('noreset') !== '1';   // debug: ?noreset=1 lets the state evolve between timed frames
    let nf = 0; { const w0 = now(); while (now() - w0 < 1000) { await frame(false, rs || nf === 0); nf++; } }   // warm-up 1 s (the first frame always resets)
    const fr = []; for (let r = 0; r < 15; r++) fr.push(await frame(ts, rs));
    result.warmup_frames = nf;
    const o = new Float32Array(await read(accB, 16 * n)); let capped = 0; for (let k = 0; k < n; k++) if (o[4 * k + 3] !== 0) capped++;
    if (!rs) {   // debug: the state after the frames
      const P2 = new Float32Array(await read(inB, 16 * n)), V = new Float32Array(await read(velB, 16 * n));
      let ext = 0, vmax = 0, amax = 0; for (let k = 0; k < n; k++) { for (let a = 0; a < 3; a++) ext = Math.max(ext, Math.abs(P2[4 * k + a])); vmax = Math.max(vmax, Math.hypot(V[4 * k], V[4 * k + 1], V[4 * k + 2])); amax = Math.max(amax, Math.hypot(o[4 * k], o[4 * k + 1], o[4 * k + 2])); }
      result.debug = { ext, vmax, amax, mass0: P2[3], frames: nf + 15 };
    }
    const row = { method, n, theta, quad, frame_wall_ms: median(fr.map((f) => f.wall)), frame_gpu_ms: ts ? median(fr.map((f) => f.gpu)) : null,
      frame_gpu_range: ts ? [Math.min(...fr.map((f) => f.gpu)), Math.max(...fr.map((f) => f.gpu))] : null, walk_capped: capped, hidden: document.hidden };
    result.rows.push(row); log(JSON.stringify(row));
    for (const b of [pristine, inB, accB, velB, ub]) b.destroy(); T.destroy();
    await fetch(`/result?name=${label}`, { method: 'POST', body: JSON.stringify(result) });
  }
  result.finished = true; await fetch(`/result?name=${label}`, { method: 'POST', body: JSON.stringify(result) }); log('DONE');
})().catch(async (e) => { log(`ERROR ${e.stack || e}`); await fetch(`/result?name=${label}`, { method: 'POST', body: JSON.stringify({ ...result, error: String(e), finished: true }) }); });
