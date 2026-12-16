// The browser benchmark: WebGPU kernels (f32) for the three workloads, ramped in size with a system check before
// each step, then the WebAssembly cases in a worker, once per build (plain, simd128). The WGSL kernels are the same
// formulas as gpu/metal_bench.swift and src/scale.rs's soa32 kernels; accuracy is against the formula in f64 here.
//
// GPU kernel time: one pass submitted and awaited (onSubmittedWorkDone) gives t1; when t1 is under 30 ms, K passes
// in one submission give tK, and the kernel time is (tK - t1) / (K - 1), which removes the fixed submit-and-wait cost.
// For larger passes the kernel time is t1 (it includes that fixed cost, about 0.1 to 0.5 ms). Wall time is one pass
// with the inputs packed into f32 and written (writeBuffer), the dispatch, a copy to a mappable buffer, mapAsync and
// reading every output. N-body passes are split into submissions of at most 65,536 target bodies.
const q = new URLSearchParams(location.search);
const label = q.get('label') || 'browser';
const parts = (q.get('parts') || 'gpu,plain,simd128').split(',');
const budget = Number(q.get('budget') || 15);
const gpuSizes = (q.get('gpusizes') || '10,100,1000,10000,100000,1000000').split(',').map(Number);
const wasmSizes = (q.get('wasmsizes') || '10,100,1000,10000,100000,1000000').split(',').map(Number);
const logEl = document.getElementById('log');
const log = (s) => { logEl.textContent += s + '\n'; console.log(s); };
const now = () => performance.now() / 1e3;
const median = (v) => v.slice().sort((a, b) => a - b)[v.length >> 1];
const vmax = (v) => v.reduce((a, b) => (b > a ? b : a), -Infinity);
const sysmon = async () => (await fetch('/sysmon')).json();
const result = { label, userAgent: navigator.userAgent, crossOriginIsolated: self.crossOriginIsolated, gpu: [], wasm: {} };
// Visibility: a hidden page (another tab, another desktop, minimised) is throttled and its threads may be moved to
// slower cores, so every change is recorded with the wall-clock time, and each row says whether the page was hidden
// at any time during it.
result.visibility = [{ epoch: Date.now() / 1e3, state: document.visibilityState, focus: document.hasFocus() }];
document.addEventListener('visibilitychange', () => result.visibility.push({ epoch: Date.now() / 1e3, state: document.visibilityState }));
addEventListener('blur', () => result.visibility.push({ epoch: Date.now() / 1e3, state: 'blur' }));
addEventListener('focus', () => result.visibility.push({ epoch: Date.now() / 1e3, state: 'focus' }));
const post = () => fetch(`/result?name=${label}`, { method: 'POST', body: JSON.stringify(result) });

function uniform(count, seed) {
  let s = BigInt.asUintN(64, BigInt(seed));
  const out = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    s ^= BigInt.asUintN(64, s << 13n); s ^= s >> 7n; s ^= BigInt.asUintN(64, s << 17n);
    out[i] = Number(s >> 11n) / 2 ** 53;
  }
  return out;
}
const SEED_AB = 0x9E3779B97F4A7C15n, SEED_VX = 0x2545F4914F6CDD1Dn, SEED_NB = 0x0123456789ABCDEFn;

const WGSL = /* wgsl */ `
struct Ab { f: vec3f, ep: f32, em: f32, n: u32 };
@group(0) @binding(0) var<storage, read> dirs: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> outAb: array<vec4f>;
@group(0) @binding(2) var<uniform> ab: Ab;
@compute @workgroup_size(256) fn aberrate(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= ab.n) { return; }
  let n = normalize(dirs[i].xyz); let f = ab.f;
  let a = ab.ep * dot(n + f, n + f) * 0.25; let b = ab.em * dot(n - f, n - f) * 0.25; let d = a + b;
  outAb[i] = vec4f((f * (a - b) + cross(f, cross(n, f))) / d, d);
}`;
const WGSL_VX = /* wgsl */ `
struct Vx { r0: vec4f, r1: vec4f, r2: vec4f, x0: vec4f, n: vec4f, v: vec4f, ex: vec4f,
            t0: f32, g: f32, omvv: f32, shrink: f32, ep: f32, em: f32, et: f32, count: u32 };
@group(0) @binding(0) var<storage, read> xi: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> outVx: array<vec4f>;
@group(0) @binding(2) var<uniform> p: Vx;
@compute @workgroup_size(256) fn seen(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x; if (i >= p.count) { return; }
  let a = xi[i].xyz; let n = p.n.xyz; let v = p.v.xyz; let ex = p.ex.xyz;
  let r = vec3f(dot(p.r0.xyz, a), dot(p.r1.xyz, a), dot(p.r2.xyz, a));
  let p0 = p.x0.xyz + r - n * (dot(r, n) * p.shrink);
  let w0 = ex - (p0 + v * (p.et - p.t0));
  let ww = dot(w0, w0); let wv = dot(w0, v); let s = sqrt(wv * wv + p.omvv * ww);
  let u = select(ww / (s - wv), (wv + s) / p.omvv, wv >= 0.0);
  let t = p.et - u; let x = p0 + v * (t - p.t0); let k = normalize(ex - x);
  let den = p.em * dot(k + n, k + n) * 0.25 + p.ep * dot(k - n, k - n) * 0.25;
  outVx[2u * i] = vec4f(x, t); outVx[2u * i + 1u] = vec4f(k, 1.0 / den);
}`;
const WGSL_NB = /* wgsl */ `
struct Nb { n: u32, first: u32 };
@group(0) @binding(0) var<storage, read> pm: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> acc: array<vec4f>;
@group(0) @binding(2) var<uniform> nb: Nb;
const TILE = 256u;
var<workgroup> tile: array<vec4f, 256>;
@compute @workgroup_size(256) fn newton(@builtin(global_invocation_id) gid: vec3u, @builtin(local_invocation_index) lid: u32) {
  let i = nb.first + gid.x;
  var xi = vec3f(0.0); if (i < nb.n) { xi = pm[i].xyz; }
  var s = vec3f(0.0);
  for (var base = 0u; base < nb.n; base += TILE) {
    let j = base + lid;
    if (j < nb.n) { tile[lid] = pm[j]; } else { tile[lid] = vec4f(0.0); }
    workgroupBarrier();
    let lim = min(TILE, nb.n - base);
    for (var k = 0u; k < lim; k++) {
      let q = tile[k]; let d = q.xyz - xi; let r2 = dot(d, d);
      let inv = inverseSqrt(r2);
      s += d * select(0.0, q.w * inv * inv * inv, r2 > 0.0);
    }
    workgroupBarrier();
  }
  if (i < nb.n) { acc[i] = vec4f(s, 0.0); }
}`;

async function gpuBench() {
  if (!navigator.gpu) { log('no WebGPU'); result.gpu.push({ error: 'navigator.gpu missing' }); return; }
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) { log('no adapter'); result.gpu.push({ error: 'no adapter' }); return; }
  const info = adapter.info || {};
  const L = adapter.limits;
  const device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: L.maxStorageBufferBindingSize, maxBufferSize: L.maxBufferSize } });
  result.adapter = { vendor: info.vendor, architecture: info.architecture, description: info.description, maxStorageBufferBindingSize: L.maxStorageBufferBindingSize, maxBufferSize: L.maxBufferSize, features: [...adapter.features] };
  log(`adapter ${JSON.stringify(result.adapter)}`);
  device.lost.then((e) => log(`DEVICE LOST: ${e.message}`));
  const pipe = (code, entry) => device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: entry } });
  const P = { ab: pipe(WGSL, 'aberrate'), vx: pipe(WGSL_VX, 'seen'), nb: pipe(WGSL_NB, 'newton') };
  const S = GPUBufferUsage;

  // builds one workload at size n: returns { encodePass(enc), upload(), readback() -> Float32Array, check(out) }
  function build(wl, n) {
    const inLen = 4 * n, outLen = (wl === 'vx' ? 8 : 4) * n;
    const inB = device.createBuffer({ size: inLen * 4, usage: S.STORAGE | S.COPY_DST });
    const outB = device.createBuffer({ size: outLen * 4, usage: S.STORAGE | S.COPY_SRC });
    const readB = device.createBuffer({ size: outLen * 4, usage: S.MAP_READ | S.COPY_DST });
    const staging = new Float32Array(inLen);
    let src, pack, groups = [], check;
    if (wl === 'ab') {
      const u = uniform(2 * n, SEED_AB); src = new Float64Array(3 * n);
      for (let i = 0; i < n; i++) { const z = 2 * u[2 * i] - 1, a = 2 * Math.PI * u[2 * i + 1], r = Math.sqrt(1 - z * z); src[3 * i] = r * Math.cos(a); src[3 * i + 1] = r * Math.sin(a); src[3 * i + 2] = z; }
      const w = [0.6, -0.4, 0.5], phi = Math.hypot(...w), f = w.map((x) => x / phi);
      const ub = device.createBuffer({ size: 32, usage: S.UNIFORM | S.COPY_DST });
      const ua = new ArrayBuffer(32); new Float32Array(ua, 0, 5).set([...f, Math.exp(phi), Math.exp(-phi)]); new Uint32Array(ua, 20, 1)[0] = n;
      device.queue.writeBuffer(ub, 0, ua);
      groups = [{ bg: device.createBindGroup({ layout: P.ab.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: inB } }, { binding: 1, resource: { buffer: outB } }, { binding: 2, resource: { buffer: ub } }] }), wg: Math.ceil(n / 256), p: P.ab }];
      pack = () => { for (let i = 0; i < n; i++) { staging[4 * i] = src[3 * i]; staging[4 * i + 1] = src[3 * i + 1]; staging[4 * i + 2] = src[3 * i + 2]; } };
      check = (o) => {
        const ang = [], dop = []; const step = Math.max(1, Math.floor(n / 200000));
        for (let i = 0; i < n; i += step) {
          const x = src[3 * i], y = src[3 * i + 1], z = src[3 * i + 2], nn = Math.hypot(x, y, z), N = [x / nn, y / nn, z / nn];
          const P2 = N.map((v, k) => v + f[k]), M2 = N.map((v, k) => v - f[k]);
          const a = Math.exp(phi) * (P2[0] ** 2 + P2[1] ** 2 + P2[2] ** 2) * 0.25, b = Math.exp(-phi) * (M2[0] ** 2 + M2[1] ** 2 + M2[2] ** 2) * 0.25, d = a + b;
          const c = [N[1] * f[2] - N[2] * f[1], N[2] * f[0] - N[0] * f[2], N[0] * f[1] - N[1] * f[0]];
          const pp = [f[1] * c[2] - f[2] * c[1], f[2] * c[0] - f[0] * c[2], f[0] * c[1] - f[1] * c[0]];
          const ref = [0, 1, 2].map((k) => (f[k] * (a - b) + pp[k]) / d);
          const e = Math.hypot(o[4 * i] - ref[0], o[4 * i + 1] - ref[1], o[4 * i + 2] - ref[2]);
          ang.push(2 * Math.asin(e / 2)); dop.push(Math.abs(o[4 * i + 3] - d) / d);
        }
        return { angle_rad_max: vmax(ang), angle_rad_median: median(ang), doppler_rel_max: vmax(dop), doppler_rel_median: median(dop) };
      };
    } else if (wl === 'vx') {
      const u = uniform(3 * n, SEED_VX); src = new Float64Array(3 * n);
      for (let i = 0; i < n; i++) { src[3 * i] = 20 * (u[3 * i] - 0.5); src[3 * i + 1] = 3 * (u[3 * i + 1] - 0.5); src[3 * i + 2] = 3 * (u[3 * i + 2] - 0.5); }
      const w = [-0.9, 0.2, 0], phi = Math.hypot(...w), g = Math.cosh(phi), gb = Math.sinh(phi), N = w.map((x) => x / phi), V = N.map((x) => (x * gb) / g);
      const X0 = [400, 30, 0], omvv = 1 / (g * g), shrink = 1 - 1 / g, ep = Math.exp(phi), em = Math.exp(-phi), et = 1500;
      const ua = new ArrayBuffer(144); const fa = new Float32Array(ua);
      fa.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...X0, 0, ...N, 0, ...V, 0, 0, 0, 0, 0, 0, g, omvv, shrink, ep, em, et]); new Uint32Array(ua, 140, 1)[0] = n;
      const ub = device.createBuffer({ size: 144, usage: S.UNIFORM | S.COPY_DST }); device.queue.writeBuffer(ub, 0, ua);
      groups = [{ bg: device.createBindGroup({ layout: P.vx.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: inB } }, { binding: 1, resource: { buffer: outB } }, { binding: 2, resource: { buffer: ub } }] }), wg: Math.ceil(n / 256), p: P.vx }];
      pack = () => { for (let i = 0; i < n; i++) { staging[4 * i] = src[3 * i]; staging[4 * i + 1] = src[3 * i + 1]; staging[4 * i + 2] = src[3 * i + 2]; } };
      check = (o) => {
        const te = [], ka = [], dp = []; const step = Math.max(1, Math.floor(n / 200000));
        const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        for (let i = 0; i < n; i += step) {
          const r = [src[3 * i], src[3 * i + 1], src[3 * i + 2]], rn = dot(r, N) * shrink;
          const p0 = [0, 1, 2].map((k) => X0[k] + r[k] - N[k] * rn), w0 = [0, 1, 2].map((k) => -(p0[k] + V[k] * et));
          const ww = dot(w0, w0), wv = dot(w0, V), s = Math.sqrt(wv * wv + omvv * ww), uu = wv >= 0 ? (wv + s) / omvv : ww / (s - wv);
          const t = et - uu, x = [0, 1, 2].map((k) => p0[k] + V[k] * t), dl = Math.hypot(...x), K = x.map((v) => -v / dl);
          const kp = K.map((v, k) => v + N[k]), km = K.map((v, k) => v - N[k]);
          const den = em * dot(kp, kp) * 0.25 + ep * dot(km, km) * 0.25;
          te.push(Math.abs(o[8 * i + 3] - t));
          ka.push(2 * Math.asin(Math.hypot(o[8 * i + 4] - K[0], o[8 * i + 5] - K[1], o[8 * i + 6] - K[2]) / 2));
          dp.push(Math.abs(o[8 * i + 7] - 1 / den) * den);
        }
        return { emit_t_abs_max: vmax(te), emit_t_abs_median: median(te), k_rad_max: vmax(ka), k_rad_median: median(ka), doppler_rel_max: vmax(dp), doppler_rel_median: median(dp) };
      };
    } else {
      const u = uniform(6 * n, BigInt.asUintN(64, SEED_NB ^ BigInt(n))); src = new Float64Array(4 * n); const rad = Math.cbrt(n);
      for (let i = 0; i < n; i++) { src[4 * i + 3] = 1 + 0.5 * u[6 * i]; for (let k = 0; k < 3; k++) src[4 * i + k] = (2 * u[6 * i + k] - 1) * rad; }
      for (let first = 0; first < n; first += 65536) {
        const ub = device.createBuffer({ size: 16, usage: S.UNIFORM | S.COPY_DST }); device.queue.writeBuffer(ub, 0, new Uint32Array([n, first, 0, 0]));
        groups.push({ bg: device.createBindGroup({ layout: P.nb.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: inB } }, { binding: 1, resource: { buffer: outB } }, { binding: 2, resource: { buffer: ub } }] }), wg: Math.ceil(Math.min(65536, n - first) / 256), p: P.nb });
      }
      pack = () => staging.set(src);
      check = (o) => {
        const rel = []; const step = Math.max(1, Math.floor(n / (n >= 500000 ? 300 : 2000)));
        for (let i = 0; i < n; i += step) {
          let ax = 0, ay = 0, az = 0; const xi = src[4 * i], yi = src[4 * i + 1], zi = src[4 * i + 2];
          for (let j = 0; j < n; j++) { if (j === i) continue; const dx = src[4 * j] - xi, dy = src[4 * j + 1] - yi, dz = src[4 * j + 2] - zi, r2 = dx * dx + dy * dy + dz * dz, s = src[4 * j + 3] / (r2 * Math.sqrt(r2)); ax += dx * s; ay += dy * s; az += dz * s; }
          rel.push(Math.hypot(o[4 * i] - ax, o[4 * i + 1] - ay, o[4 * i + 2] - az) / Math.hypot(ax, ay, az));
        }
        return { rel_max: vmax(rel), rel_median: median(rel), sampled: rel.length };
      };
    }
    pack(); device.queue.writeBuffer(inB, 0, staging);
    // one submission per group (N-body: per 65,536 targets), each awaited, so no one submission runs long
    const runPasses = async (k) => {
      for (const gr of groups) {
        const enc = device.createCommandEncoder(); const cp = enc.beginComputePass();
        cp.setPipeline(gr.p); cp.setBindGroup(0, gr.bg);
        for (let r = 0; r < k; r++) cp.dispatchWorkgroups(gr.wg);
        cp.end(); device.queue.submit([enc.finish()]);
        await device.queue.onSubmittedWorkDone();
      }
    };
    const wall = async () => {
      const t = now(); pack(); device.queue.writeBuffer(inB, 0, staging); await runPasses(1);
      const enc = device.createCommandEncoder(); enc.copyBufferToBuffer(outB, 0, readB, 0, outLen * 4); device.queue.submit([enc.finish()]);
      await readB.mapAsync(GPUMapMode.READ); const o = new Float32Array(readB.getMappedRange().slice(0)); readB.unmap();
      return { s: now() - t, o };
    };
    const destroy = () => { inB.destroy(); outB.destroy(); readB.destroy(); };
    return { runPasses, wall, check, destroy };
  }

  for (const wl of ['ab', 'vx', 'nb']) {
    let last = null;
    for (const n of gpuSizes) {
      const work = (m) => (wl === 'nb' ? m * m : m);
      if (last && (last.s * work(n)) / work(last.n) > budget) { result.gpu.push({ workload: wl, n, skipped: `estimated ${((last.s * work(n)) / work(last.n)).toFixed(1)} s > budget` }); log(`gpu ${wl} ${n} skipped`); break; }
      const sys = await sysmon();
      if (sys.risky) { result.gpu.push({ workload: wl, n, stopped: sys }); log(`gpu stopped: ${JSON.stringify(sys)}`); break; }
      const b = build(wl, n);
      const timeK = async (k) => { const t = now(); await b.runPasses(k); return now() - t; };
      await timeK(1);
      const t1 = median([await timeK(1), await timeK(1), await timeK(1)]);
      let kernel = t1, K = 1;
      if (t1 < 0.03) {
        K = 2;
        for (;;) { const s = await timeK(K); if (s > 0.03 || K >= 1 << 16) break; K *= s < 0.003 ? 10 : 2; }
        const rows = []; for (let r = 0; r < 5; r++) rows.push(((await timeK(K)) - (await timeK(1))) / (K - 1));
        kernel = Math.max(median(rows), 0);
      }
      const walls = []; let o;
      for (let r = 0; r < (t1 > 0.3 ? 2 : 7); r++) { const w = await b.wall(); walls.push(w.s); o = w.o; }
      const acc = b.check(o);
      const items = wl === 'nb' ? (n * (n - 1)) / 2 : n;
      const after = await sysmon();
      const row = { workload: wl, n, kernel_ms: kernel * 1e3, submit_wait_1_ms: t1 * 1e3, K, wall_ms: median(walls) * 1e3, ns_per_item_kernel: (kernel * 1e9) / items, ns_per_item_wall: (median(walls) * 1e9) / items, ...acc, system_before: sys, system_after: after };
      result.gpu.push(row);
      log(`gpu ${wl} ${String(n).padStart(8)} kernel ${row.kernel_ms.toFixed(4)} ms  wall ${row.wall_ms.toFixed(3)} ms  ${JSON.stringify(acc)}  gpu ${after.gpu_util_pct}% mem ${after.mem_available_gb.toFixed(0)} GB thermal ${after.thermal}`);
      b.destroy();
      last = { n, s: median(walls) };
      await post();
    }
  }
}

function wasmBench(build) {
  return new Promise((resolve) => {
    const w = new Worker('wasm-worker.js');
    w.onmessage = ({ data }) => { if (data.log) log(data.log + (document.hidden ? '  [PAGE HIDDEN]' : '')); if (data.done) { w.terminate(); resolve(data.done); } };
    w.onerror = (e) => { log(`worker error ${e.message}`); resolve({ error: e.message }); };
    w.postMessage({ build, budget, sizes: wasmSizes, only: q.get('only') || '' });
  });
}

(async () => {
  log(`${navigator.userAgent}  crossOriginIsolated=${self.crossOriginIsolated}`);
  try {
    if (parts.includes('gpu')) { await gpuBench(); await post(); }
    for (const build of ['plain', 'simd128']) if (parts.includes(build)) { result.wasm[build] = await wasmBench(build); await post(); }
  } catch (e) { log(`ERROR ${e.stack || e}`); result.error = String(e); }
  result.finished = true; await post(); log('DONE');
})();
