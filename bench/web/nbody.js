// Round 7 in the browser: the GPU Newtonian force pass of gpu/nbody_gpu.swift in WebGPU (f32), checked against an
// f64 direct sum in JavaScript. Methods: tiled (round 6), split (sources of each target over S slices, then a fixed-
// order reduction; S swept), bh (Barnes-Hut: octree built here in JS in Morton order, walked on the GPU without a
// stack), raw (tiled without re-centring). Everything but raw is converted to f32 relative to the mean position.
//
// Address: nbody.html?label=chrome&methods=tiled,split,bh&sizes=10,100,...&dist=cube|plummer&offset=0&budget=15
// Timing as page.js: one pass submitted and awaited gives t1; under 30 ms, K passes in one submission give
// (tK - t1) / (K - 1). A 0.2 s warm-up comes first. Before each size: /sysmon (stop if risky). Visibility changes are
// logged; every row says whether the page was hidden while it ran. Results: POST /result?name=<label>.
// Round 8 adds gbo and gbo0.7: the tree built on the GPU (gputree.js), walked as an octree; its build is timed the
// same way (all its dispatches in one compute pass), stage by stage too, and checked for structure after a build.
// With timestamp-query (Chrome; ?ts=0 turns it off) each force pass also records gpu_ms_timestamp, GPU time without
// main-thread waits.
import { makeTreePipelines, makeTree, checkTree, leafFrom } from './gputree.js';
const q = new URLSearchParams(location.search);
const label = q.get('label') || 'browser';
const methods = (q.get('methods') || 'tiled,split,bh').split(',');
const sizes = (q.get('sizes') || '10,100,1000,3000,10000,30000,100000,300000,1000000').split(',').map(Number);
const dist = q.get('dist') || 'cube';
const offset = Number(q.get('offset') || 0);
const budget = Number(q.get('budget') || 15);
const logEl = document.getElementById('log');
const log = (s) => { logEl.textContent += s + '\n'; console.log(s); };
const now = () => performance.now() / 1e3;
const median = (v) => v.slice().sort((a, b) => a - b)[v.length >> 1];
const vmax = (v) => v.reduce((a, b) => (b > a ? b : a), -Infinity);
const result = { label, dist, offset, userAgent: navigator.userAgent, rows: [], visibility: [{ epoch: Date.now() / 1e3, state: document.visibilityState }] };
let hiddenSince = document.hidden ? now() : null, hiddenAny = false;
document.addEventListener('visibilitychange', () => {
  result.visibility.push({ epoch: Date.now() / 1e3, state: document.visibilityState });
  if (document.hidden) { hiddenSince = now(); hiddenAny = true; }
});
const post = () => fetch(`/result?name=${label}`, { method: 'POST', body: JSON.stringify(result) });

function uniform(count, seed) {
  let s = BigInt.asUintN(64, BigInt(seed));
  const out = new Float64Array(count);
  for (let i = 0; i < count; i++) { s ^= BigInt.asUintN(64, s << 13n); s ^= s >> 7n; s ^= BigInt.asUintN(64, s << 17n); out[i] = Number(s >> 11n) / 2 ** 53; }
  return out;
}
// as gpu/nbody_gpu.swift `bodies`: x (3n, f64), m (n)
function bodies(n) {
  const rad = Math.cbrt(n), u = uniform(6 * n, BigInt.asUintN(64, 0x0123456789ABCDEFn ^ BigInt(n)));
  const x = new Float64Array(3 * n), m = new Float64Array(n), cx = offset * rad;
  for (let i = 0; i < n; i++) {
    m[i] = 1 + 0.5 * u[6 * i];
    if (dist === 'plummer') {
      const a = rad / 4, f = Math.max(Math.min(u[6 * i + 1], 0.999), 1e-9);
      const r = Math.min(a / Math.sqrt(f ** (-2 / 3) - 1), 20 * a);
      const z = 2 * u[6 * i + 2] - 1, ph = 2 * Math.PI * u[6 * i + 3], qq = Math.sqrt(1 - z * z);
      x[3 * i] = cx + qq * Math.cos(ph) * r; x[3 * i + 1] = qq * Math.sin(ph) * r; x[3 * i + 2] = z * r;
    } else {
      x[3 * i] = cx + (2 * u[6 * i + 1] - 1) * rad; x[3 * i + 1] = (2 * u[6 * i + 2] - 1) * rad; x[3 * i + 2] = (2 * u[6 * i + 3] - 1) * rad;
    }
  }
  return { x, m };
}

// Octree in Morton order (16 bits an axis, a 48-bit code held exactly in a double), leaves of <= 16 bodies.
// Node layout (12 words): com.xyz, mass, box centre.xyz, half side (f32); next, first body or -1, count, 0 (i32).
function buildTree(rel, m, leaf = 16) {
  const n = m.length;
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const v = rel[3 * i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  const half = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 * (1 + 1e-9) + 1e-300;
  const c0 = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2), base = c0.map((c) => c - half), scale = 65536 / (2 * half);
  const spread8 = new Uint32Array(256);
  for (let v = 0; v < 256; v++) { let r = 0; for (let b = 0; b < 8; b++) if (v & (1 << b)) r |= 1 << (3 * b); spread8[v] = r; }
  const codes = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const g = [0, 1, 2].map((k) => Math.max(0, Math.min(65535, Math.floor((rel[3 * i + k] - base[k]) * scale))));
    const hiPart = (spread8[g[0] >> 8] << 2) | (spread8[g[1] >> 8] << 1) | spread8[g[2] >> 8];
    const loPart = (spread8[g[0] & 255] << 2) | (spread8[g[1] & 255] << 1) | spread8[g[2] & 255];
    codes[i] = hiPart * 16777216 + loPart;
  }
  const order = new Uint32Array(n); for (let i = 0; i < n; i++) order[i] = i;
  order.sort((a, b) => codes[a] - codes[b]);
  const sc = new Float64Array(n); for (let k = 0; k < n; k++) sc[k] = codes[order[k]];
  const f = [], iv = [];   // floats (8 a node) and ints (4 a node), joined at the end
  const octant = (code, level) => Math.floor(code / 2 ** (3 * (15 - level))) % 8;
  function build(a, b, level, c, h) {
    const me = iv.length / 4;
    f.push(0, 0, 0, 0, c[0], c[1], c[2], h); iv.push(-1, -1, 0, 0);
    let mass = 0, mx = 0, my = 0, mz = 0;
    for (let k = a; k < b; k++) { const j = order[k]; mass += m[j]; mx += rel[3 * j] * m[j]; my += rel[3 * j + 1] * m[j]; mz += rel[3 * j + 2] * m[j]; }
    if (b - a <= leaf || level >= 16) { iv[4 * me + 1] = a; iv[4 * me + 2] = b - a; }
    else {
      let s = a;
      while (s < b) {
        const oct = octant(sc[s], level);
        let l = s, r = b;
        while (l < r) { const mid = (l + r) >> 1; if (octant(sc[mid], level) <= oct) l = mid + 1; else r = mid; }
        const off = [oct & 4 ? 1 : -1, oct & 2 ? 1 : -1, oct & 1 ? 1 : -1].map((v) => v * h / 2);
        build(s, l, level + 1, [c[0] + off[0], c[1] + off[1], c[2] + off[2]], h / 2);
        s = l;
      }
    }
    f[8 * me] = mx / mass; f[8 * me + 1] = my / mass; f[8 * me + 2] = mz / mass; f[8 * me + 3] = mass;
    iv[4 * me] = iv.length / 4;
  }
  build(0, n, 0, c0, half);
  const count = iv.length / 4, buf = new ArrayBuffer(48 * count), F = new Float32Array(buf), I = new Int32Array(buf);
  for (let k = 0; k < count; k++) {
    for (let w = 0; w < 8; w++) F[12 * k + w] = f[8 * k + w];
    for (let w = 0; w < 4; w++) I[12 * k + 8 + w] = iv[4 * k + w];
    if (I[12 * k + 8] >= count) I[12 * k + 8] = -1;
  }
  return { order, buf, count };
}

const WGSL = /* wgsl */ `
struct Nb { n: u32, first: u32, slices: u32, len: u32 };
@group(0) @binding(0) var<storage, read> pm: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@group(0) @binding(2) var<uniform> nb: Nb;
var<workgroup> tile: array<vec4f, 256>;
fn pairs(xi: vec3f, lo: u32, hi: u32, lid: u32) -> vec3f {
  var s = vec3f(0.0);
  for (var base = lo; base < hi; base += 256u) {
    let j = base + lid;
    if (j < hi) { tile[lid] = pm[j]; } else { tile[lid] = vec4f(0.0); }
    workgroupBarrier();
    let lim = min(256u, hi - base);
    for (var k = 0u; k < lim; k++) {
      let q = tile[k]; let d = q.xyz - xi; let r2 = dot(d, d); let inv = inverseSqrt(r2);
      s += d * select(0.0, q.w * inv * inv * inv, r2 > 0.0);
    }
    workgroupBarrier();
  }
  return s;
}
@compute @workgroup_size(256) fn tiled(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) lid: u32) {
  let i = nb.first + g.x;
  var xi = vec3f(0.0); if (i < nb.n) { xi = pm[i].xyz; }
  let s = pairs(xi, 0u, nb.n, lid);
  if (i < nb.n) { out[i] = vec4f(s, 0.0); }
}
// workgroup (x, y): targets x*256.., sources of slice y; out holds slices * n partial sums
@compute @workgroup_size(256) fn split(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) lid: u32) {
  let i = w.x * 256u + lid;
  let lo = w.y * nb.len; let hi = min(lo + nb.len, nb.n);
  var xi = vec3f(0.0); if (i < nb.n) { xi = pm[i].xyz; }
  let s = pairs(xi, lo, hi, lid);
  if (i < nb.n) { out[w.y * nb.n + i] = vec4f(s, 0.0); }
}`;
const WGSL_REDUCE = /* wgsl */ `
struct Nb { n: u32, first: u32, slices: u32, len: u32 };
@group(0) @binding(0) var<storage, read> partial: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> acc: array<vec4f>;
@group(0) @binding(2) var<uniform> nb: Nb;
@compute @workgroup_size(256) fn reduce(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= nb.n) { return; }
  var s = vec3f(0.0);
  for (var y = 0u; y < nb.slices; y++) { s += partial[y * nb.n + i].xyz; }
  acc[i] = vec4f(s, 0.0);
}`;
const WGSL_BH = /* wgsl */ `
struct Node { com_m: vec4f, box: vec4f, link: vec4i };
struct Bh { n: u32, first: u32, theta2: f32, pad: u32 };
@group(0) @binding(0) var<storage, read> pm: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> acc: array<vec4f>;
@group(0) @binding(2) var<storage, read> nodes: array<Node>;
@group(0) @binding(3) var<uniform> a: Bh;
@compute @workgroup_size(128) fn bh(@builtin(global_invocation_id) g: vec3u) {
  let i = a.first + g.x; if (i >= a.n) { return; }
  let p = pm[i].xyz;
  var s = vec3f(0.0);
  var k = 0;
  // Step cap: a correct walk visits each node at most once (< 2n steps); a bad tree (a link that loops back) would
  // otherwise spin the GPU until the browser kills the device. Past the cap the walk stops and acc.w = 1 flags it.
  var steps = 0u; let cap = 4u * a.n + 8u; var capped = 0.0;
  loop {
    if (k < 0) { break; }
    steps++; if (steps > cap) { capped = 1.0; break; }
    let nd = nodes[k];
    if (nd.link.y >= 0) {
      // a leaf holds at most 16 bodies; more means a bad tree. One check a leaf: clamping the loop's bound instead
      // cost 25 % in Chrome (round 8). WGSL keeps every array read in bounds.
      if (nd.link.z > 16) { capped = 1.0; break; }
      for (var b = nd.link.y; b < nd.link.y + nd.link.z; b++) {
        let q = pm[b]; let d = q.xyz - p; let r2 = dot(d, d); let inv = inverseSqrt(r2);
        s += d * select(0.0, q.w * inv * inv * inv, r2 > 0.0);
      }
      k = nd.link.x;
      continue;
    }
    let d = nd.com_m.xyz - p; let r2 = dot(d, d); let side = 2.0 * nd.box.w;
    let o = abs(p - nd.box.xyz);
    let inside = max(o.x, max(o.y, o.z)) <= nd.box.w;
    if (!inside && side * side < a.theta2 * r2) {
      let inv = inverseSqrt(r2); s += d * (nd.com_m.w * inv * inv * inv); k = nd.link.x;
    } else { k = k + 1; }
  }
  acc[i] = vec4f(s, capped);
}`;

// f64 reference on sampled bodies: relative max and median, and max over the typical (median) force
function check(x, m, o, order) {
  const n = m.length, step = Math.max(1, Math.floor(n / (n >= 300000 ? 300 : 2000)));
  const errs = [], mags = [];
  const back = new Uint32Array(n); for (let k = 0; k < n; k++) back[order ? order[k] : k] = k;
  for (let i = 0; i < n; i += step) {
    let ax = 0, ay = 0, az = 0;
    for (let j = 0; j < n; j++) { if (j === i) continue; const dx = x[3 * j] - x[3 * i], dy = x[3 * j + 1] - x[3 * i + 1], dz = x[3 * j + 2] - x[3 * i + 2], r2 = dx * dx + dy * dy + dz * dz, s = m[j] / (r2 * Math.sqrt(r2)); ax += dx * s; ay += dy * s; az += dz * s; }
    const k = back[i];
    errs.push(Math.hypot(o[4 * k] - ax, o[4 * k + 1] - ay, o[4 * k + 2] - az)); mags.push(Math.hypot(ax, ay, az));
  }
  const rel = errs.map((e, k) => e / mags[k]);
  return { rel_max: vmax(rel), rel_median: median(rel), err_over_typical_max: vmax(errs) / median(mags), sampled: errs.length };
}

(async () => {
  log(`${navigator.userAgent}  crossOriginIsolated=${self.crossOriginIsolated}`);
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  const L = adapter.limits;
  const hasTs = adapter.features.has('timestamp-query') && q.get('ts') !== '0';   // ?ts=0 leaves the feature off
  // the subgroup-ballot scatter (gputree.js): with `subgroups` and a subgroup size of exactly 32; ?sg=0 turns it off
  const ai = adapter.info || {};
  const useSg = adapter.features.has('subgroups') && ai.subgroupMinSize === 32 && ai.subgroupMaxSize === 32 && q.get('sg') !== '0';
  result.subgroup_sort = useSg; result.subgroup_sizes = [ai.subgroupMinSize, ai.subgroupMaxSize];
  const device = await adapter.requestDevice({ requiredFeatures: [...(hasTs ? ['timestamp-query'] : []), ...(useSg ? ['subgroups'] : [])], requiredLimits: { maxStorageBufferBindingSize: L.maxStorageBufferBindingSize, maxBufferSize: L.maxBufferSize } });
  result.timestamp_query = hasTs;
  device.lost.then((e) => log(`DEVICE LOST: ${e.message}`));
  result.adapter = { vendor: adapter.info?.vendor, architecture: adapter.info?.architecture, maxBufferSize: L.maxBufferSize };
  const S = GPUBufferUsage;
  const mod = device.createShaderModule({ code: WGSL });
  const P = {
    tiled: device.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'tiled' } }),
    split: device.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'split' } }),
    reduce: device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: WGSL_REDUCE }), entryPoint: 'reduce' } }),
    bh: device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: WGSL_BH }), entryPoint: 'bh' } }),
  };
  const leafSize = leafFrom(q.get('leaf')); result.leaf = leafSize;   // ?leaf=N, 1 to 255, default 4 (round 10)
  const TP = makeTreePipelines(device, { subgroups: useSg, leaf: leafSize });
  async function submitOne(passes, k = 1) {   // all dispatches in one compute pass (writes are visible between dispatches)
    const enc = device.createCommandEncoder(); const cp = enc.beginComputePass();
    for (let r = 0; r < k; r++) for (const ps of passes) { cp.setPipeline(ps.p); cp.setBindGroup(0, ps.g); (ps.ind ? cp.dispatchWorkgroupsIndirect(ps.ind, ps.off) : cp.dispatchWorkgroups(...ps.wg)); }
    cp.end(); device.queue.submit([enc.finish()]); await device.queue.onSubmittedWorkDone();
  }
  async function readBuf(buf, size) {
    const rb = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const enc = device.createCommandEncoder(); enc.copyBufferToBuffer(buf, 0, rb, 0, size); device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ); const out = rb.getMappedRange().slice(0); rb.unmap(); rb.destroy(); return out;
  }
  const uni = (words) => { const b = device.createBuffer({ size: 16, usage: S.UNIFORM | S.COPY_DST }); device.queue.writeBuffer(b, 0, words); return b; };
  const bg = (p, bufs) => device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: bufs.map((buffer, binding) => ({ binding, resource: { buffer } })) });
  async function submit(passes, k = 1) {   // passes: [{p, g, wg: [x, y]}...] run k times, each group of a pass one submission
    const enc = device.createCommandEncoder();
    for (let r = 0; r < k; r++) for (const ps of passes) { const cp = enc.beginComputePass(); cp.setPipeline(ps.p); cp.setBindGroup(0, ps.g); (ps.ind ? cp.dispatchWorkgroupsIndirect(ps.ind, ps.off) : cp.dispatchWorkgroups(...ps.wg)); cp.end(); }
    device.queue.submit([enc.finish()]);
    await device.queue.onSubmittedWorkDone();
  }
  async function timePass(run) {   // run(k) submits k passes and waits
    // Warm up for at least 0.5 s and until three runs in a row agree to 10% (at most 3 s): after a CPU-side check
    // the GPU clock can be low, and a 0.2 s warm-up let a 10 ms walk read as 34 ms in Chrome (round 8).
    const t = async (k) => { const s = now(); await run(k); return now() - s; };
    const w0 = now(), last3 = [];
    for (;;) { last3.push(await t(1)); if (last3.length > 3) last3.shift(); const el = now() - w0;
      if (el > 3 || (el > 0.5 && last3.length === 3 && Math.max(...last3) < 1.1 * Math.min(...last3))) break; }
    const t1 = median([await t(1), await t(1), await t(1), await t(1), await t(1), await t(1), await t(1)]);
    if (t1 >= 0.03) return { s: t1, K: 1 };
    let K = 2;
    for (;;) { const s = await t(K); if (s > 0.03 || K >= 4096) break; K *= s < 0.003 ? 10 : 2; }
    const rows = []; for (let r = 0; r < 5; r++) rows.push(((await t(K)) - (await t(1))) / (K - 1));
    return { s: Math.max(median(rows), 0), K };
  }

  for (const method of methods) {
    let last = null;
    for (const n of sizes) {
      const isGpuTree = method.startsWith('gbo') || method.startsWith('gqo'), withQuad = method.startsWith('gqo');
      const isBh = method.startsWith('bh') || isGpuTree;
      const work = (k) => (isBh ? k * Math.log2(Math.max(k, 2)) : k * k);
      if (method === 'split' && n > 300000) { result.rows.push({ method, n, skipped: 'above 3e5 the best split is one slice' }); break; }
      if (last && (last.s * work(n)) / work(last.n) > budget) { result.rows.push({ method, n, skipped: `estimated ${((last.s * work(n)) / work(last.n)).toFixed(1)} s > budget` }); log(`${method} ${n} skipped`); break; }
      const sys = await (await fetch('/sysmon')).json();
      if (sys.risky) { result.rows.push({ method, n, stopped: sys }); log(`stopped ${JSON.stringify(sys)}`); break; }
      hiddenAny = document.hidden;
      const { x, m } = bodies(n);
      let cx = 0, cy = 0, cz = 0, mt = 0;
      if (method !== 'raw') { for (let i = 0; i < n; i++) { cx += x[3 * i] * m[i]; cy += x[3 * i + 1] * m[i]; cz += x[3 * i + 2] * m[i]; mt += m[i]; } cx /= mt; cy /= mt; cz /= mt; }
      const rel = new Float64Array(3 * n); for (let i = 0; i < n; i++) { rel[3 * i] = x[3 * i] - cx; rel[3 * i + 1] = x[3 * i + 1] - cy; rel[3 * i + 2] = x[3 * i + 2] - cz; }
      const inB = device.createBuffer({ size: 16 * n, usage: S.STORAGE | S.COPY_DST });
      const accB = device.createBuffer({ size: 16 * n, usage: S.STORAGE | S.COPY_SRC });
      const readB = device.createBuffer({ size: 16 * n, usage: S.MAP_READ | S.COPY_DST });
      const pmData = new Float32Array(4 * n);
      let order = null, extra = {}, run, cleanup = [], runPasses = null, afterWalk = null;
      if (isGpuTree) {
        const theta = method.length === 3 ? 0.5 : Number(method.slice(3));
        for (let i = 0; i < n; i++) pmData.set([rel[3 * i], rel[3 * i + 1], rel[3 * i + 2], m[i]], 4 * i);
        device.queue.writeBuffer(inB, 0, pmData);
        const T = makeTree(device, TP, n, inB, accB, { quad: withQuad, quadPasses: Number(q.get('qpasses') || 64) }); cleanup.push(T);
        const names = withQuad ? ['keys', 'sort', 'sums', 'nodes', 'quad', 'relink'] : ['keys', 'sort', 'sums', 'nodes', 'relink'];
        const all = names.flatMap((st) => T.stages[st]);
        const tb = await timePass((k) => submitOne(all, k));
        extra.theta = theta; extra.tree_build_ms_gpu = tb.s * 1e3; extra.build_K = tb.K; extra.dispatches = all.length; extra.build_stages_ms = {};
        // The stage-by-stage timing and the structure check now run after the walk is timed (afterWalk below): with
        // them first, the walk and the stages read 2-3x slow in some runs, in both browsers (round 8, cause open).
        afterWalk = async () => {
          for (const st of names) extra.build_stages_ms[st] = (await timePass((k) => submitOne(T.stages[st], k))).s * 1e3;
          await submitOne(all);
          if (withQuad) extra.quad_passes = Number(q.get('qpasses') || 64);
          if (withQuad && n > 1) {   // the root's flag and Q against a direct f64 sum over the bodies (relative coordinates, f32)
            extra.quad_root_done = new Uint32Array(await readBuf(T.readyA, 4))[0] === 1;
            { const qa = new Uint32Array(await readBuf(T.qArgs, 12 * T.quadPassesMax + 8)); extra.quad_passes_used = qa[3 * T.quadPassesMax]; extra.tree_depth = qa[3 * T.quadPassesMax + 1]; }
            const gq = new Float32Array(await readBuf(T.quadB, 32));
            let M = 0, c = [0, 0, 0]; for (let i = 0; i < n; i++) { const w = Math.fround(m[i]); M += w; for (let a = 0; a < 3; a++) c[a] += w * Math.fround(rel[3 * i + a]); }
            c = c.map((v) => v / M); const cq = [0, 0, 0, 0, 0, 0];
            for (let i = 0; i < n; i++) { const w = Math.fround(m[i]), d = [0, 1, 2].map((a) => Math.fround(rel[3 * i + a]) - c[a]), r2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
              for (let a = 0; a < 3; a++) cq[a] += w * (3 * d[a] * d[a] - r2); cq[3] += 3 * w * d[0] * d[1]; cq[4] += 3 * w * d[0] * d[2]; cq[5] += 3 * w * d[1] * d[2]; }
            const g6 = [gq[0], gq[1], gq[2], gq[3], gq[4], gq[5]], sc = Math.max(...cq.map(Math.abs));
            extra.root_quad_rel_err = Math.max(...g6.map((v, k) => Math.abs(v - cq[k]))) / sc;
          }
          extra.check = checkTree(new Uint32Array(await readBuf(T.keysA, 4 * n)), new Uint32Array(await readBuf(T.valsA, 4 * n)), await readBuf(T.nodes2, 48 * Math.max(n - 1, 1)), new Int32Array(await readBuf(T.rope2, 4 * n)), m, TP.leaf);
        };
        await submitOne(all);
        order = new Uint32Array(await readBuf(T.valsA, 4 * n));
        const passes = T.walk(theta); runPasses = passes;
        run = async (k) => { for (const ps of passes) await submit([ps], k); };
      } else if (isBh) {
        const theta = method === 'bh' ? 0.5 : Number(method.slice(2));
        const t0 = now(); const tree = buildTree(rel, m); extra.tree_build_ms_js = (now() - t0) * 1e3; extra.nodes = tree.count; extra.theta = theta;
        order = tree.order;
        for (let k = 0; k < n; k++) { const j = order[k]; pmData.set([rel[3 * j], rel[3 * j + 1], rel[3 * j + 2], m[j]], 4 * k); }
        const nodeB = device.createBuffer({ size: tree.buf.byteLength, usage: S.STORAGE | S.COPY_DST }); device.queue.writeBuffer(nodeB, 0, tree.buf); cleanup.push(nodeB);
        const passes = [];
        for (let first = 0; first < n; first += 262144) {
          const ub = device.createBuffer({ size: 16, usage: S.UNIFORM | S.COPY_DST }); const w = new ArrayBuffer(16);
          new Uint32Array(w, 0, 2).set([n, first]); new Float32Array(w, 8, 1)[0] = theta * theta; device.queue.writeBuffer(ub, 0, w);
          passes.push({ p: P.bh, g: bg(P.bh, [inB, accB, nodeB, ub]), wg: [Math.ceil(Math.min(262144, n - first) / 128)] });
        }
        runPasses = passes;
        run = async (k) => { for (const ps of passes) await submit([ps], k); };
      } else {
        for (let i = 0; i < n; i++) pmData.set([rel[3 * i], rel[3 * i + 1], rel[3 * i + 2], m[i]], 4 * i);
        if (method === 'split') {
          let best = null; const sweep = {};
          for (let Sl = 1; ; Sl *= 2) {
            if (16 * n * Sl > L.maxStorageBufferBindingSize) break;
            const partB = device.createBuffer({ size: 16 * n * Sl, usage: S.STORAGE }); cleanup.push(partB);
            const len = Math.ceil(n / Sl), ub = uni(new Uint32Array([n, 0, Sl, len]));
            const passes = [{ p: P.split, g: bg(P.split, [inB, partB, ub]), wg: [Math.ceil(n / 256), Sl] }, { p: P.reduce, g: bg(P.reduce, [partB, accB, ub]), wg: [Math.ceil(n / 256)] }];
            device.queue.writeBuffer(inB, 0, pmData);
            const r = async (k) => submit(passes, k);
            const tm = await timePass(r);
            sweep[Sl] = tm.s * 1e3;
            if (!best || tm.s < best.tm.s) best = { Sl, tm, r };
            if (tm.s > 1.3 * best.tm.s || n / (2 * Sl) < 64 || Sl >= 1024) break;
          }
          extra.slices = best.Sl; extra.sweep_ms = sweep; run = best.r;
        } else {
          const passes = [];
          for (let first = 0; first < n; first += 65536) passes.push({ p: P.tiled, g: bg(P.tiled, [inB, accB, uni(new Uint32Array([n, first, 0, 0]))]), wg: [Math.ceil(Math.min(65536, n - first) / 256)] });
          run = async (k) => { for (const ps of passes) await submit([ps], k); };
        }
      }
      if (!isGpuTree) device.queue.writeBuffer(inB, 0, pmData);
      const tm = await timePass(run);
      if (hasTs && runPasses) {   // GPU time of one force pass from timestamp queries: all its passes in one submission,
        // a begin/end pair each, summed; median of 7. Unlike gpu_ms it does not include waits on the main thread.
        const qs = device.createQuerySet({ type: 'timestamp', count: 2 * runPasses.length });
        const qb = device.createBuffer({ size: 16 * runPasses.length, usage: S.QUERY_RESOLVE | S.COPY_SRC });
        const tsv = [];
        for (let r = 0; r < 7; r++) {
          const enc = device.createCommandEncoder();
          runPasses.forEach((ps, i) => { const cp = enc.beginComputePass({ timestampWrites: { querySet: qs, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1 } }); cp.setPipeline(ps.p); cp.setBindGroup(0, ps.g); (ps.ind ? cp.dispatchWorkgroupsIndirect(ps.ind, ps.off) : cp.dispatchWorkgroups(...ps.wg)); cp.end(); });
          enc.resolveQuerySet(qs, 0, 2 * runPasses.length, qb, 0); device.queue.submit([enc.finish()]);
          const t = new BigInt64Array(await readBuf(qb, 16 * runPasses.length)); let g = 0;
          for (let i = 0; i < runPasses.length; i++) g += Number(t[2 * i + 1] - t[2 * i]) / 1e6;
          tsv.push(g);
        }
        extra.gpu_ms_timestamp = median(tsv); extra.gpu_ms_timestamp_range = [Math.min(...tsv), Math.max(...tsv)];
        qs.destroy(); qb.destroy();
      }
      const enc = device.createCommandEncoder(); enc.copyBufferToBuffer(accB, 0, readB, 0, 16 * n); device.queue.submit([enc.finish()]);
      await readB.mapAsync(GPUMapMode.READ); const o = new Float32Array(readB.getMappedRange().slice(0)); readB.unmap();
      const acc = check(rel, m, o, order);
      if (isBh) { let c = 0; for (let k = 0; k < n; k++) if (o[4 * k + 3] !== 0) c++; extra.walk_capped = c; }   // walks that hit the step cap
      if (afterWalk) await afterWalk();
      const after = await (await fetch('/sysmon')).json();
      const row = { method, n, dist, offset, gpu_ms: tm.s * 1e3, K: tm.K, ...extra, ...acc, hidden: hiddenAny || document.hidden, epoch_end: Date.now() / 1e3, system_before: sys, system_after: after };
      result.rows.push(row);
      log(`${method.padEnd(6)} ${String(n).padStart(8)}  ${row.gpu_ms.toFixed(4)} ms  rel ${acc.rel_max.toExponential(2)} / ${acc.rel_median.toExponential(2)}  vs typical ${acc.err_over_typical_max.toExponential(2)}  ${JSON.stringify(extra)}${row.hidden ? '  [HIDDEN]' : ''}`);
      for (const b of [inB, accB, readB, ...cleanup]) b.destroy();
      last = { n, s: tm.s };
      await post();
    }
  }
  result.finished = true; await post(); log('DONE');
})().catch((e) => { log(`ERROR ${e.stack || e}`); result.error = String(e); result.finished = true; post(); });
