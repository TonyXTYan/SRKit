// Round 15: CPU and GPU together in the browser. Each frame:
//   GPU: an N-body frame (round 9's whole frame, optional) and a pass over every event that estimates in f32 when
//        its light reaches the seat, flagging those due this frame (with `margin` frames to spare either side);
//   CPU: web workers settle each flagged event exactly (SRKit's arrival_tick: the integer check c dt >= |dx| on the
//        millisecond tick and metre grid, R71.3) and run optional game logic on those that arrive this frame.
// Against: the CPU alone (`cpu`), where the workers scan every event in f64 themselves. A controller (`auto`) picks
// how many workers to use each frame from the measured times. The scene is src/arrive.rs (bench only).
// Address: arrive.html?label=r15-chrome&events=1000000&perframe=400&radius=100&nbody=300000
//            &configs=gpu:1,gpu:2,gpu:4,gpu:8,cpu:4,cpu:8,auto&seconds=10
// A config is `gpu:K` (GPU filter, K workers settle), `cpu:K` (K workers scan and settle), `auto` (GPU filter, the
// controller picks K), each with an optional `:wN` (N rounds of synthetic logic per arrival).
import { makeTreePipelines, makeTree, leafFrom } from './gputree.js';
const q = new URLSearchParams(location.search);
const num = (k, d) => Number(q.get(k) ?? d);
const label = q.get('label') || 'arrive', E = num('events', 1000000), perframe = num('perframe', 400), radius = num('radius', 100);
const est = q.get('est') || 'raw';   // raw: f32 (t, x) of each event; rebased: f64 arrival times from the CPU
const beta = num('beta', 0), hz = num('hz', 120), margin = num('margin', 1), nb = num('nbody', 0), seconds = num('seconds', 10);
const inflight = num('inflight', 1);   // frames in flight: the CPU settles one frame while the GPU works on the next
const maxW = num('workers', Math.min(navigator.hardwareConcurrency || 8, 16)), checkN = num('check', 30), build = q.get('build') || 'plain';
const configs = (q.get('configs') || 'gpu:1,gpu:2,gpu:4,gpu:8,cpu:4,cpu:8,auto').split(',');
const nextTick = q.get('driver') === 'timer' ? (f) => setTimeout(f, 1) : (f) => requestAnimationFrame(f);
const logEl = document.getElementById('log');
const log = (s) => { logEl.textContent += s + '\n'; console.log(s); };
const now = () => performance.now();
const pct = (v, p) => { const a = v.slice().sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : null; };
const mean = (v) => v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
const dtYr = 1 / (60 * hz), span = (E / perframe) * dtYr, framesTotal = Math.floor(E / perframe);
const budget = 1000 / hz;
const result = { label, userAgent: navigator.userAgent, events: E, perframe, radius, beta, hz, margin, nbody: nb, seconds, max_workers: maxW,
  build, hardware_concurrency: navigator.hardwareConcurrency, crossOriginIsolated: self.crossOriginIsolated, rows: [], hidden: document.hidden };
document.addEventListener('visibilitychange', () => { if (document.hidden) result.hidden = true; });
const post = () => fetch(`/result?name=${label}`, { method: 'POST', body: JSON.stringify(result) });

const ARRIVE = `struct A { n: u32, cap: u32, lo: f32, hi: f32, beta: f32, p0: f32, p1: f32, p2: f32 };
@group(0) @binding(0) var<storage, read> ev: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<atomic<u32>>;
@group(0) @binding(2) var<uniform> a: A;
// the seat moves at beta along x through the origin at t = 0; D is the event's place minus the seat's at emission,
// s the light's travel time: |D - v s| = s, s = D^2 / (D.v + sqrt((D.v)^2 + (1 - v^2) D^2)) (no cancellation)
@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= a.n) { return; }
  let e = ev[i];
  let v = vec3f(a.beta, 0.0, 0.0);
  let D = e.yzw - v * e.x;
  let dv = dot(D, v); let d2 = dot(D, D);
  let s = select(d2 / (dv + sqrt(dv * dv + (1.0 - a.beta * a.beta) * d2)), 0.0, d2 == 0.0);
  // est=rebased: the CPU gave each event's arrival time in f64, stored small (relative to game time 0) in .x
  let ta = select(e.x + s, e.x, a.p0 > 0.5);
  if (ta >= a.lo && ta < a.hi) { let k = atomicAdd(&out[0], 1u); if (k < a.cap) { atomicStore(&out[k + 1u], i); } }
}`;
// carries the timestamps (an empty pass lost the device). It binds the flag list and the frame's last output, so the
// browser orders it after the passes that write them: with no bindings, Chrome ran the end marker before the frame's
// work (round 15: GPU times of -0.07 ms). The guarded statements never run; they only make the bindings used.
const MARK = `@group(0) @binding(0) var<storage, read_write> o: array<atomic<u32>>;
@group(0) @binding(1) var<storage, read_write> p: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x == 7u) { atomicAdd(&o[0], 0u); p[0] = p[0]; }
}`;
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

// workers, each answering in order
function makeWorker() {
  const w = new Worker('arrive-worker.js'); const queue = [];
  w.onmessage = ({ data }) => queue.shift()(data);
  w.onerror = (e) => log(`WORKER ERROR ${e.message}`);
  return { ask: (m) => new Promise((r) => { queue.push(r); w.postMessage(m); }), w };
}

(async () => {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  const ai = adapter.info || {};
  const useSg = adapter.features.has('subgroups') && ai.subgroupMinSize === 32 && ai.subgroupMaxSize === 32 && q.get('sg') !== '0';
  const ts = adapter.features.has('timestamp-query');
  const device = await adapter.requestDevice({ requiredFeatures: [...(ts ? ['timestamp-query'] : []), ...(useSg ? ['subgroups'] : [])],
    requiredLimits: { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxBufferSize: adapter.limits.maxBufferSize } });
  device.lost.then((info) => { result.device_lost = `${info.reason}: ${info.message}`; log(`DEVICE LOST ${result.device_lost}`); });
  device.addEventListener('uncapturederror', (e) => { (result.gpu_errors ||= []).push(String(e.error.message)); log(`GPU ERROR ${e.error.message}`); });
  const S = GPUBufferUsage;
  log(`${navigator.userAgent}\nevents ${E}, ${perframe} a frame (span ${span.toFixed(4)} yr, ${framesTotal} frames), radius ${radius} ly, beta ${beta}, margin ${margin} frames, N-body ${nb}, workers up to ${maxW}, crossOriginIsolated ${self.crossOriginIsolated}`);

  // the scene: the page's own instance gives the events for the GPU; every worker builds the same one
  const mod = await WebAssembly.compileStreaming(fetch(`/wasm/${build}.wasm`));
  const M = (await WebAssembly.instantiate(mod, {})).exports;
  const seed = 7; M.arr_setup(E, seed, radius, span, beta, hz);
  const ev64 = new Float64Array(M.memory.buffer, M.arr_events_ptr(), 4 * E), ev32 = new Float32Array(4 * E);
  for (let i = 0; i < 4 * E; i++) ev32[i] = ev64[i];
  if (est === 'rebased') {   // what the CPU does after each course change of the seat: every arrival time in f64
    const t = now(); const tp = M.arr_recv_all(); result.recompute_ms_one_thread = now() - t; const ta = new Float64Array(M.memory.buffer, tp, E);   // (the call may grow memory: view after it)
    for (let i = 0; i < E; i++) ev32[4 * i] = ta[i];
    log(`rebased: arrival times recomputed in ${result.recompute_ms_one_thread.toFixed(1)} ms on one thread`);
  }
  result.est = est;
  const workers = [];
  for (let i = 0; i < maxW; i++) workers.push(makeWorker());
  const ready = await Promise.all(workers.map((w) => w.ask({ cmd: 'setup', build, n: E, seed, radius, span, beta, hz })));
  result.worker_setup_ms = ready.map((r) => r.events_ms);

  // GPU: events, the flag list, the arrival pass
  const cap = 1 << 16;
  const evB = device.createBuffer({ size: 16 * E, usage: S.STORAGE | S.COPY_DST }); device.queue.writeBuffer(evB, 0, ev32);
  const outB = device.createBuffer({ size: 4 * (cap + 1), usage: S.STORAGE | S.COPY_SRC | S.COPY_DST });
  const aB = device.createBuffer({ size: 32, usage: S.UNIFORM | S.COPY_DST });
  const arrive = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: ARRIVE }), entryPoint: 'main' } });
  const ag = device.createBindGroup({ layout: arrive.getBindGroupLayout(0), entries: [evB, outB, aB].map((buffer, binding) => ({ binding, resource: { buffer } })) });
  // one slot per frame in flight: its timestamps and its read-back buffer
  const slots = [...Array(inflight)].map(() => ({ free: true,
    qs: ts ? device.createQuerySet({ type: 'timestamp', count: 2 }) : null,
    qb: ts ? device.createBuffer({ size: 16, usage: S.QUERY_RESOLVE | S.COPY_SRC }) : null,
    stage: device.createBuffer({ size: 16 + 4 * (cap + 1), usage: S.MAP_READ | S.COPY_DST }) }));
  const markP = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: MARK }), entryPoint: 'main' } });
  let markG = null;   // made once the frame's last output buffer is known
  const mark = (enc, qs, w) => { const cp = enc.beginComputePass({ timestampWrites: { querySet: qs, ...w } }); cp.setPipeline(markP); cp.setBindGroup(0, markG); cp.dispatchWorkgroups(1); cp.end(); };
  const zero = new Uint32Array(1);

  // the N-body frame (round 9's fqo0.8, softened, every frame from the same state)
  let encodeNbody = null, resetNbody = null, lastB = evB;
  if (nb > 0) {
    const P = makeTreePipelines(device, { subgroups: useSg, leaf: leafFrom(q.get('leaf')) });
    const kick = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: KICK }), entryPoint: 'main' } });
    const rad = Math.cbrt(nb); let s = 0x2545F4914F6CDD1Dn; const rnd = () => { s ^= BigInt.asUintN(64, s << 13n); s ^= s >> 7n; s ^= BigInt.asUintN(64, s << 17n); return Number(s >> 11n) / 2 ** 53; };
    const pm = new Float32Array(4 * nb); for (let i = 0; i < nb; i++) pm.set([(2 * rnd() - 1) * rad, (2 * rnd() - 1) * rad, (2 * rnd() - 1) * rad, 1 + 0.5 * rnd()], 4 * i);
    const pristine = device.createBuffer({ size: 16 * nb, usage: S.STORAGE | S.COPY_SRC | S.COPY_DST }); device.queue.writeBuffer(pristine, 0, pm);
    const inB = device.createBuffer({ size: 16 * nb, usage: S.STORAGE | S.COPY_DST | S.COPY_SRC });
    const accB = device.createBuffer({ size: 16 * nb, usage: S.STORAGE | S.COPY_SRC });
    const velB = device.createBuffer({ size: 16 * nb, usage: S.STORAGE | S.COPY_DST | S.COPY_SRC });
    const T = makeTree(device, P, nb, inB, accB, { quad: true, quadPasses: 64 });
    const ub = device.createBuffer({ size: 16, usage: S.UNIFORM | S.COPY_DST }); const w = new ArrayBuffer(16);
    new Uint32Array(w, 0, 1)[0] = nb; new Float32Array(w, 4, 1)[0] = 1e-3; device.queue.writeBuffer(ub, 0, w);
    const kg = device.createBindGroup({ layout: kick.getBindGroupLayout(0), entries: [inB, velB, accB, T.valsA, ub].map((buffer, binding) => ({ binding, resource: { buffer } })) });
    lastB = inB;
    const build = ['keys', 'sort', 'sums', 'nodes', 'quad', 'relink'].flatMap((st) => T.stages[st]), walk = T.walk(0.8, 0.1);
    // the reset (a copy and a clear) goes first in the command buffer, as in frame.js: after a compute pass it lost
    // the device in Chrome ("Insufficient Memory", as round 10's separate copy-and-clear submission did)
    resetNbody = (enc) => { enc.copyBufferToBuffer(pristine, 0, inB, 0, 16 * nb); enc.clearBuffer(velB); };
    // as frame.js: the whole build in one pass (it carries the first timestamp), the walk passes, the kick
    encodeNbody = (enc, qs) => {
      let cp = enc.beginComputePass(qs ? { timestampWrites: { querySet: qs, beginningOfPassWriteIndex: 0 } } : undefined);
      for (const ps of build) { cp.setPipeline(ps.p); cp.setBindGroup(0, ps.g); (ps.ind ? cp.dispatchWorkgroupsIndirect(ps.ind, ps.off) : cp.dispatchWorkgroups(...ps.wg)); }
      cp.end();
      for (const ps of walk) { cp = enc.beginComputePass(); cp.setPipeline(ps.p); cp.setBindGroup(0, ps.g); (ps.ind ? cp.dispatchWorkgroupsIndirect(ps.ind, ps.off) : cp.dispatchWorkgroups(...ps.wg)); cp.end(); }
      cp = enc.beginComputePass(); cp.setPipeline(kick); cp.setBindGroup(0, kg); cp.dispatchWorkgroups(Math.ceil(nb / 256)); cp.end();
    };
  }

  markG = device.createBindGroup({ layout: markP.getBindGroupLayout(0), entries: [outB, lastB].map((buffer, binding) => ({ binding, resource: { buffer } })) });

  // one frame: GPU work, read back the flags (and last frame's... this frame's timestamps), settle on the workers
  async function frame(f, mode, k, work, check, tsOn = ts) {
    const t0 = now(); const ts = tsOn;
    const slot = slots.find((x) => x.free); slot.free = false;
    const { qs, qb, stage } = slot;
    const fw = f % framesTotal;
    const enc = device.createCommandEncoder();
    if (resetNbody) resetNbody(enc);
    if (encodeNbody) encodeNbody(enc, ts ? qs : null); else if (ts) mark(enc, qs, { beginningOfPassWriteIndex: 0 });
    if (mode !== 'cpu') {
      const u = new ArrayBuffer(32); new Uint32Array(u, 0, 2).set([E, cap]);
      new Float32Array(u, 8, 4).set([(fw - margin) * dtYr, (fw + 1 + margin) * dtYr, beta, est === 'rebased' ? 1 : 0]);
      device.queue.writeBuffer(aB, 0, u);
      device.queue.writeBuffer(outB, 0, zero);   // (a clearBuffer at the start of the frame lost the device in Chrome)
      const cp = enc.beginComputePass(); cp.setPipeline(arrive); cp.setBindGroup(0, ag); cp.dispatchWorkgroups(Math.ceil(E / 256)); cp.end();
    }
    if (ts) { mark(enc, qs, { endOfPassWriteIndex: 1 }); enc.resolveQuerySet(qs, 0, 2, qb, 0); enc.copyBufferToBuffer(qb, 0, stage, 0, 16); }
    if (mode !== 'cpu') enc.copyBufferToBuffer(outB, 0, stage, 16, 4 * (cap + 1));
    let cpuP = null;
    if (mode === 'cpu') {   // the CPU scans while the GPU does its frame
      const per = Math.ceil(E / k);
      cpuP = Promise.all(workers.slice(0, k).map((w, i) => w.ask({ cmd: 'scan', f: fw, a: i * per, b: Math.min(E, (i + 1) * per), work })));
    }
    device.queue.submit([enc.finish()]);
    await stage.mapAsync(GPUMapMode.READ);
    const t1 = now();
    const buf = stage.getMappedRange();
    const gpu = ts ? Number(new BigInt64Array(buf, 0, 2)[1] - new BigInt64Array(buf, 0, 2)[0]) / 1e6 : null;
    let flagged = 0, overflow = false, idx = null;
    if (mode !== 'cpu') {
      const c = new Uint32Array(buf, 16, 1)[0]; flagged = c; overflow = c > cap;
      idx = new Uint32Array(buf, 20, Math.min(c, cap)).slice();
    }
    stage.unmap(); slot.free = true;
    let reps;
    if (mode === 'cpu') reps = await cpuP;
    else {
      idx.sort();   // atomics give the flags in any order; sorted, the split and the results do not depend on it
      const per = Math.ceil(idx.length / k);
      reps = await Promise.all(workers.slice(0, k).map((w, i) => w.ask({ cmd: 'settle', f: fw, idx: idx.subarray(i * per, Math.min(idx.length, (i + 1) * per)), work, check })));
    }
    const t2 = now();
    return { wall: t2 - t0, readback: t1 - t0, cpu: t2 - t1, gpu, flagged, overflow, inside: reps.reduce((a, r) => a + r.inside, 0),
      worker_ms: Math.max(...reps.map((r) => r.ms)), list: check ? reps.flatMap((r) => r.list) : null };
  }

  // a first frame without timestamps, as frame.js and round 10's loop begin (a first submission with them lost the
  // device here: "Insufficient Memory")
  await frame(0, 'gpu', 1, 0, false, false);
  // check: the GPU filter plus exact settling finds every arrival, frame by frame (against the exact list)
  if (checkN > 0) {
    let misses = 0, extras = 0, flaggedSum = 0, insideSum = 0;
    for (let i = 0; i < checkN; i++) {
      const f = Math.floor((i + 0.5) * framesTotal / checkN);
      const r = await frame(f, 'gpu', maxW, 0, true);
      const due = await workers[0].ask({ cmd: 'due', f });
      const got = new Set(r.list), want = new Set(due.list);
      for (const x of want) if (!got.has(x)) misses++;
      for (const x of got) if (!want.has(x)) extras++;
      flaggedSum += r.flagged; insideSum += due.count;
    }
    result.check = { frames: checkN, arrivals: insideSum, missed: misses, extra: extras, flagged: flaggedSum, flagged_per_arrival: flaggedSum / Math.max(insideSum, 1) };
    log(`check: ${JSON.stringify(result.check)}`); await post();
  }

  for (const cfg of configs) {
    const parts = cfg.split(':'), mode = parts[0];
    const work = Number((parts.find((p) => p.startsWith('w')) || 'w0').slice(1));
    let k = mode === 'auto' ? 1 : Math.min(maxW, Number(parts[1]));
    // warm-up 1 s, then `seconds` of frames, one in flight, started from the display's animation frames
    const recs = [], gaps = [], done = []; let f = 0, pending = 0, last = now(), hold = 0; const kHist = {};
    await new Promise((resolve) => {
      const tStart = now();
      const tick = () => {
        const t = now(); gaps.push(t - last); last = t;
        if (t - tStart > 1000 * (seconds + 1)) { resolve(); return; }
        if (pending < inflight) {
          pending++;
          frame(f++, mode, k, work, false).then((r) => {
            pending--;
            const tEnd = now(); done.push(tEnd);
            if (tEnd - tStart > 1000) { recs.push(r); kHist[k] = (kHist[k] || 0) + 1; }
            if (mode === 'auto' && ++hold >= 10) {   // the controller: enough workers that the frame fits, no more
              const target = 0.7 * budget;
              if (r.wall > target && r.cpu > 0.3 * r.wall && k < maxW) { k++; hold = 0; }
              else if (r.wall < 0.4 * budget && k > 1) { k--; hold = 0; }
            }
          });
        }
        nextTick(tick);
      };
      nextTick(tick);
    });
    while (pending > 0) await new Promise((r) => setTimeout(r, 5));
    const intervals = done.slice(1).map((t, i) => t - done[i]).slice(Math.floor(done.length / (seconds + 1)));
    const col = (key) => recs.map((r) => r[key]).filter((v) => v !== null);
    const row = { config: cfg, mode, workers: mode === 'auto' ? kHist : k, work, frames: recs.length, hidden: document.hidden,
      wall_ms_median: pct(col('wall'), 0.5), wall_ms_p99: pct(col('wall'), 0.99), wall_ms_max: pct(col('wall'), 1),
      late: recs.filter((r) => r.wall > budget).length, gpu_ms_median: pct(col('gpu'), 0.5), readback_ms_median: pct(col('readback'), 0.5),
      cpu_ms_median: pct(col('cpu'), 0.5), cpu_ms_p99: pct(col('cpu'), 0.99), worker_ms_median: pct(col('worker_ms'), 0.5),
      flagged_mean: mean(col('flagged')), inside_mean: mean(col('inside')), overflow_frames: recs.filter((r) => r.overflow).length,
      raf_gap_ms_median: pct(gaps, 0.5), inflight, frame_interval_ms_median: pct(intervals, 0.5), frame_interval_ms_p99: pct(intervals, 0.99) };
    result.rows.push(row); log(JSON.stringify(row)); await post();
  }
  workers.forEach((w) => w.w.terminate());
  result.finished = true; await post(); log('DONE');
})().catch(async (e) => { log(`ERROR ${e.stack || e}`); result.error = String(e); result.finished = true; await post(); });
