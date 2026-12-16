// CI for the GPU kernels of rounds 5 to 10, in Node, on a software GPU (Mesa's lavapipe through Dawn, the `webgpu`
// package): the benchmark pages page.js and nbody.js run unchanged, at small sizes, with the DOM, the page's server
// and the visibility events replaced by stubs, and their rows are checked here. So CI runs the same WGSL, the same
// GPU tree build (gputree.js) and the same f64 reference checks the benchmarks report, on every push. Timings from a
// software GPU mean nothing and are not checked.
//
// A second check ties the pages' own f64 references to SRKit itself: the aberration and light-cone formulas that
// page.js checks the GPU against are compared with SRKit's JavaScript binding (dist/srkit.js, from
// tools/build_js.py) on the same inputs.
//
//     python3 -I tools/build_js.py && (cd bench/web && npm ci && node ci_gpu.mjs)
//
// Exits non-zero on any failure. Needs a Vulkan driver (Linux: mesa-vulkan-drivers).
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));

// ---- child: run one page with stubs, print its posted result on the last line ----
if (process.argv[2] === 'page') {
  const [, , , file, search] = process.argv;
  const { create, globals } = await import('webgpu');
  Object.assign(globalThis, globals);
  const gpu = create([]);
  let last = null;
  const stub = { textContent: '' };
  Object.assign(globalThis, {
    location: { search },
    self: globalThis,
    crossOriginIsolated: false,
    addEventListener() {},
    document: { getElementById: () => stub, visibilityState: 'visible', hidden: false, addEventListener() {}, hasFocus: () => true },
    fetch: async (url, opt) => {
      if (String(url).startsWith('/sysmon')) return { json: async () => ({ risky: false, gpu_util_pct: 0, mem_available_gb: 0, thermal: 'n/a' }) };
      if (opt?.body) last = JSON.parse(opt.body);
      return { ok: true, json: async () => ({}) };
    },
  });
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'node (ci_gpu.mjs)', gpu }, configurable: true });
  console.log = () => {};   // the pages log every row; the parent prints its own summary
  await import(path.join(here, file));
  const t0 = Date.now();
  while (!(last && last.finished) && Date.now() - t0 < 300e3) await new Promise((r) => setTimeout(r, 50));
  process.stdout.write('\n' + JSON.stringify(last) + '\n');
  process.exit(0);
}

// ---- child: section 5's GPU work, in its own process, as the pages are ----
if (process.argv[2] === 'arrive') {
  const fs = await import('node:fs');
  const src = fs.readFileSync(path.join(here, 'arrive.js'), 'utf8');
  const ARRIVE = src.match(/const ARRIVE = `([^`]*)`/)[1];
  const fx = JSON.parse(fs.readFileSync(path.join(here, 'arrive-ci.json'), 'utf8'));
  const { create, globals } = await import('webgpu');
  Object.assign(globalThis, globals);
  const gpu = create([]);   // kept referenced: when the instance was collected mid-run, Dawn aborted (futex error)
  globalThis.__gpu = gpu;
  const adapter = await gpu.requestAdapter();
  const device = await adapter.requestDevice();
  const S = GPUBufferUsage;
  const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: ARRIVE }), entryPoint: 'main' } });
  let windows = 0, flagged = 0, due = 0, misses = 0, wrong = 0;
  for (const sc of fx.scenes) {
    const n = sc.n, cap = n;
    for (const mode of ['raw', 'rebased']) {
      const ev = new Float32Array(4 * n);
      for (let i = 0; i < n; i++) ev.set(mode === 'rebased' ? [sc.recv[i], 0, 0, 0] : sc.events.slice(4 * i, 4 * i + 4), 4 * i);
      const evB = device.createBuffer({ size: ev.byteLength, usage: S.STORAGE | S.COPY_DST }); device.queue.writeBuffer(evB, 0, ev);
      const outB = device.createBuffer({ size: 4 * (cap + 1), usage: S.STORAGE | S.COPY_SRC | S.COPY_DST });
      const uB = device.createBuffer({ size: 32, usage: S.UNIFORM | S.COPY_DST });
      const rb = device.createBuffer({ size: 4 * (cap + 1), usage: S.MAP_READ | S.COPY_DST });
      const bg = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [evB, outB, uB].map((buffer, binding) => ({ binding, resource: { buffer } })) });
      const m = sc.margin_frames[mode] * sc.dt_yr;
      for (const w of sc.windows) {
        const u = new ArrayBuffer(32);
        new Uint32Array(u, 0, 2).set([n, cap]);
        new Float32Array(u, 8, 6).set([w.lo_ms / fx.year_ms - m, w.hi_ms / fx.year_ms + m, sc.beta, mode === 'rebased' ? 1 : 0, 0, 0]);
        device.queue.writeBuffer(uB, 0, u);
        const enc = device.createCommandEncoder();
        enc.clearBuffer(outB);
        const cp = enc.beginComputePass(); cp.setPipeline(pipe); cp.setBindGroup(0, bg); cp.dispatchWorkgroups(Math.ceil(n / 256)); cp.end();
        enc.copyBufferToBuffer(outB, 0, rb, 0, 4 * (cap + 1));
        device.queue.submit([enc.finish()]);
        await rb.mapAsync(GPUMapMode.READ);
        const o = new Uint32Array(rb.getMappedRange().slice(0)); rb.unmap();
        const cand = [...o.subarray(1, 1 + Math.min(o[0], cap))].sort((a, b) => a - b);
        const set = new Set(cand);
        // never a miss
        for (const i of w.due) if (!set.has(i)) misses++;
        // the exact ticks decide; the result must be the exact answer, in index order
        const got = cand.filter((i) => sc.ticks_ms[i] >= w.lo_ms && sc.ticks_ms[i] < w.hi_ms);
        if (got.length !== w.due.length || got.some((i, k) => i !== w.due[k])) wrong++;
        windows++; flagged += cand.length; due += w.due.length;
      }
    }
  }
  process.stdout.write('\n' + JSON.stringify({ windows, flagged, due, misses, wrong }) + '\n');
  process.exit(0);
}

// ---- parent ----
let checks = 0, failures = 0;
const ok = (cond, what) => { checks++; if (!cond) { failures++; console.error(`FAIL ${what}`); } };
const fmt = (x) => (typeof x === 'number' ? x.toExponential(2) : String(x));
function runPage(file, search) {
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'page', file, search], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const lines = r.stdout.trim().split('\n');
  let result = null;
  try { result = JSON.parse(lines[lines.length - 1]); } catch { /* reported below */ }
  ok(r.status === 0 && result && result.finished && !result.error, `${file}${search} ran (${r.status}) ${result?.error || ''} ${r.stderr.slice(-2000)}`);
  return result || { rows: [], gpu: [] };
}

// 1. page.js: aberration, light-cone vertices and the round-6 N-body kernel, against the page's f64 formulas
{
  const res = runPage('page.js', '?parts=gpu&gpusizes=10,1000,10000&budget=60');
  const rows = res.gpu.filter((r) => r.n);
  ok(rows.length === 9, `page.js gave 9 rows (got ${rows.length})`);
  for (const r of rows) {
    if (r.workload === 'ab') { ok(r.angle_rad_max < 1e-5 && r.doppler_rel_max < 1e-5, `aberration n=${r.n}: angle ${fmt(r.angle_rad_max)}, Doppler ${fmt(r.doppler_rel_max)}`); }
    if (r.workload === 'vx') { ok(r.emit_t_abs_max < 1e-3 && r.k_rad_max < 1e-5 && r.doppler_rel_max < 1e-5, `vertices n=${r.n}: emission t ${fmt(r.emit_t_abs_max)} (f32 at t = 1500), direction ${fmt(r.k_rad_max)}, Doppler ${fmt(r.doppler_rel_max)}`); }
    if (r.workload === 'nb') { ok(r.rel_median < 1e-5 && r.rel_max < 1e-3, `round-6 N-body n=${r.n}: rel max ${fmt(r.rel_max)}, median ${fmt(r.rel_median)}`); }
    console.log(`page   ${r.workload} ${String(r.n).padStart(6)}  ${JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => /max|median/.test(k)).map(([k, v]) => [k, Number(v.toExponential(2))])))}`);
  }
}

// 2. nbody.js: tiled and split direct sums, Barnes-Hut on the CPU-built octree (bh) and on the GPU-built tree (gbo)
const limits = {   // f32 on the GPU, measured on an M5 Max (bench/BATCH.md, rounds 7 and 8), with headroom
  direct: { med: 1e-5, over: 1e-3 },
  0.5: { med: 3e-3, over: 2e-2 },
  0.7: { med: 1e-2, over: 8e-2 },
};
// the GPU-built tree's own leaves (4 since round 10, the CPU tree keeps 16): more cells taken as one point, so more
// error at the same opening angle; measured here on the software GPU at up to 4,096 bodies (largest 4.3e-3 / 2.2e-2
// at 0.5, 2.9e-2 / 0.12 at 0.7, the 0.7 one at 10 bodies), about twice that allowed
const gpuLeafLimits = { 0.5: { med: 1e-2, over: 5e-2 }, 0.7: { med: 6e-2, over: 0.25 } };
const byKey = {};
for (const dist of ['cube', 'plummer']) {
  const res = runPage('nbody.js', `?methods=tiled,split,bh,bh0.7,gbo,gbo0.7&sizes=10,100,1000,4096&dist=${dist}&budget=60`);
  const rows = res.rows.filter((r) => r.gpu_ms !== undefined);
  ok(rows.length === 24, `nbody.js ${dist} gave 24 rows (got ${rows.length})`);
  for (const r of rows) {
    const theta = r.theta ?? 'direct', lim = r.method.startsWith('gbo') ? gpuLeafLimits[theta] : limits[theta];
    ok(r.rel_median < lim.med && r.err_over_typical_max < lim.over, `${r.method} ${dist} n=${r.n}: median ${fmt(r.rel_median)} (< ${lim.med}), max over typical ${fmt(r.err_over_typical_max)} (< ${lim.over})`);
    if (r.method.startsWith('gbo')) ok(r.check === 'ok', `GPU tree ${dist} n=${r.n}: structure ${r.check}`);
    byKey[`${r.method}|${dist}|${r.n}`] = r;
    console.log(`nbody  ${dist.padEnd(7)} ${r.method.padEnd(6)} ${String(r.n).padStart(5)}  median ${fmt(r.rel_median)}  over typical ${fmt(r.err_over_typical_max)}${r.check ? `  tree ${r.check}` : ''}${r.slices ? `  slices ${r.slices}` : ''}`);
  }
  // the GPU-built tree is no longer the CPU octree (round 10: its own leaves, a far-first walk, a bucket kept exact),
  // so its error is checked against the octree's only in size: within 4× at 4,096 bodies (2.4× at most measured
  // here), and larger at the wider opening angle, as a tree's error must be
  for (const th of ['', '0.7']) {
    const a = byKey[`bh${th}|${dist}|4096`], b = byKey[`gbo${th}|${dist}|4096`];
    ok(a && b && b.rel_median < 4 * a.rel_median, `gbo${th} against bh${th}, ${dist} 4096: median ${fmt(b?.rel_median)} against ${fmt(a?.rel_median)}`);
  }
  {
    const a = byKey[`gbo|${dist}|4096`], b = byKey[`gbo0.7|${dist}|4096`];
    ok(a && b && b.rel_median > a.rel_median, `GPU tree ${dist} 4096: error grows with the opening angle (${fmt(a?.rel_median)} at 0.5, ${fmt(b?.rel_median)} at 0.7)`);
  }
  // split and tiled are the same sums in another order
  for (const n of [1000, 4096]) {
    const a = byKey[`tiled|${dist}|${n}`], b = byKey[`split|${dist}|${n}`];
    if (a && b) ok(b.rel_max < 10 * a.rel_max + 1e-6, `split against tiled, ${dist} ${n}: ${fmt(b.rel_max)} against ${fmt(a.rel_max)}`);
  }
}
// 3. f32 far from the origin: re-centring in f64 first is what keeps the error small (round 7)
{
  const res = runPage('nbody.js', '?methods=raw,tiled,gbo&sizes=4096&offset=1000&budget=60');
  const raw = res.rows.find((r) => r.method === 'raw'), rec = res.rows.find((r) => r.method === 'tiled'), gbo = res.rows.find((r) => r.method === 'gbo');
  ok(raw && rec && raw.err_over_typical_max > 30 * rec.err_over_typical_max, `offset 1000 radii: raw ${fmt(raw?.err_over_typical_max)} against re-centred ${fmt(rec?.err_over_typical_max)} (over typical)`);
  ok(rec && rec.err_over_typical_max < limits.direct.over, `offset 1000 radii, re-centred: ${fmt(rec?.err_over_typical_max)}`);
  ok(gbo && gbo.check === 'ok' && gbo.err_over_typical_max < gpuLeafLimits[0.5].over, `offset 1000 radii, GPU tree: ${gbo?.check}, ${fmt(gbo?.err_over_typical_max)}`);
  console.log(`offset raw over typical ${fmt(raw?.err_over_typical_max)}, re-centred ${fmt(rec?.err_over_typical_max)}, GPU tree ${fmt(gbo?.err_over_typical_max)}`);
}

// 4. the pages' f64 references against SRKit's own binding
{
  const require = createRequire(import.meta.url);
  const SRKit = require(path.resolve(here, '../../dist/srkit.js'));
  const { uniform, SEED_AB, SEED_VX } = await import('./kernels.js');
  const n = 20000;
  // aberration, as page.js: w = (0.6, -0.4, 0.5)
  const u = uniform(2 * n, SEED_AB), dirs = new Float64Array(3 * n);
  for (let i = 0; i < n; i++) { const z = 2 * u[2 * i] - 1, a = 2 * Math.PI * u[2 * i + 1], r = Math.sqrt(1 - z * z); dirs.set([r * Math.cos(a), r * Math.sin(a), z], 3 * i); }
  const w = [0.6, -0.4, 0.5], phi = Math.hypot(...w), f = w.map((x) => x / phi);
  const ref = SRKit.optics.aberrateMany(w, dirs);
  let worstA = 0, worstD = 0;
  for (let i = 0; i < n; i++) {
    const N = [dirs[3 * i], dirs[3 * i + 1], dirs[3 * i + 2]];
    const P2 = N.map((v, k) => v + f[k]), M2 = N.map((v, k) => v - f[k]);
    const a = Math.exp(phi) * (P2[0] ** 2 + P2[1] ** 2 + P2[2] ** 2) * 0.25, b = Math.exp(-phi) * (M2[0] ** 2 + M2[1] ** 2 + M2[2] ** 2) * 0.25, d = a + b;
    const c = [N[1] * f[2] - N[2] * f[1], N[2] * f[0] - N[0] * f[2], N[0] * f[1] - N[1] * f[0]];
    const pp = [f[1] * c[2] - f[2] * c[1], f[2] * c[0] - f[0] * c[2], f[0] * c[1] - f[1] * c[0]];
    const o = [0, 1, 2].map((k) => (f[k] * (a - b) + pp[k]) / d);
    worstA = Math.max(worstA, Math.hypot(o[0] - ref[4 * i], o[1] - ref[4 * i + 1], o[2] - ref[4 * i + 2]));
    worstD = Math.max(worstD, Math.abs(d - ref[4 * i + 3]) / ref[4 * i + 3]);
  }
  ok(worstA < 1e-13 && worstD < 1e-13, `page.js's aberration formula against SRKit optics.aberrateMany: direction ${fmt(worstA)}, Doppler ${fmt(worstD)}`);
  console.log(`SRKit  aberration formula: direction ${fmt(worstA)}, Doppler ${fmt(worstD)} (${n} directions)`);
  // light-cone meeting of an inertial body's points, as page.js: X0 = (400, 30, 0), w = (-0.9, 0.2, 0), seen at t = 1500 from the origin
  const v = uniform(3 * n, SEED_VX), xis = new Float64Array(3 * n);
  for (let i = 0; i < n; i++) xis.set([20 * (v[3 * i] - 0.5), 3 * (v[3 * i + 1] - 0.5), 3 * (v[3 * i + 2] - 0.5)], 3 * i);
  const wv = [-0.9, 0.2, 0], ph = Math.hypot(...wv), g = Math.cosh(ph), gb = Math.sinh(ph), Nn = wv.map((x) => x / ph), V = Nn.map((x) => (x * gb) / g);
  const X0 = [400, 30, 0], omvv = 1 / (g * g), shrink = 1 - 1 / g, ep = Math.exp(ph), em = Math.exp(-ph), et = 1500;
  const seen = SRKit.body.seenBatch({ kind: 'inertial', t0: 0, X0, w: wv }, xis, et, [0, 0, 0]);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  let wT = 0, wX = 0, wDop = 0;
  for (let i = 0; i < n; i++) {
    const r = [xis[3 * i], xis[3 * i + 1], xis[3 * i + 2]], rn = dot(r, Nn) * shrink;
    const p0 = [0, 1, 2].map((k) => X0[k] + r[k] - Nn[k] * rn), w0 = [0, 1, 2].map((k) => -(p0[k] + V[k] * et));
    const ww = dot(w0, w0), wvv = dot(w0, V), s = Math.sqrt(wvv * wvv + omvv * ww), uu = wvv >= 0 ? (wvv + s) / omvv : ww / (s - wvv);
    const t = et - uu, x = [0, 1, 2].map((k) => p0[k] + V[k] * t), dl = Math.hypot(...x), K = x.map((q) => -q / dl);
    const kp = K.map((q, k) => q + Nn[k]), km = K.map((q, k) => q - Nn[k]);
    const D = 1 / (em * dot(kp, kp) * 0.25 + ep * dot(km, km) * 0.25);
    wT = Math.max(wT, Math.abs(t - seen[8 * i]) / et);
    wX = Math.max(wX, Math.hypot(x[0] - seen[8 * i + 1], x[1] - seen[8 * i + 2], x[2] - seen[8 * i + 3]) / dl);
    wDop = Math.max(wDop, Math.abs(D - seen[8 * i + 4]) / seen[8 * i + 4]);
  }
  ok(wT < 1e-13 && wX < 1e-13 && wDop < 1e-13, `page.js's light-cone formula against SRKit body.seenBatch: t ${fmt(wT)}, position ${fmt(wX)}, Doppler ${fmt(wDop)}`);
  console.log(`SRKit  light-cone formula: emission t ${fmt(wT)}, position ${fmt(wX)}, Doppler ${fmt(wDop)} (relative, ${n} points)`);
}

// 5. light arrivals: the GPU only picks candidates, the exact clock decides, and the answer is the same bytes (round 17).
// arrive.js's own WGSL (ARRIVE, read from the file so it cannot drift) flags each event whose f32 arrival estimate
// lies in a window widened by a margin; the exact 384-bit ticks then decide. web/arrive-ci.json holds the scenes, the
// windows (the loop's frames, and windows whose ends sit exactly on an event's tick) and the exact answers, written
// and checked against SRKit by bench/tests/arrival_bytes.rs. Checked here, for both of the kernel's modes: the
// flags include every event that is due (never a miss), and flags-then-exact equals the exact answer, index for index.
{
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'arrive'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  let res = null;
  try { res = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { /* reported below */ }
  ok(r.status === 0 && res, `arrival check ran (${r.status}) ${r.stderr.slice(-2000)}`);
  const { windows = 0, flagged = 0, due = 0, misses = -1, wrong = -1 } = res || {};
  ok(windows > 2000 && due > 3000, `arrival windows checked: ${windows}, arrivals ${due}`);
  ok(misses === 0, `GPU f32 filter missed ${misses} due arrivals`);
  ok(wrong === 0, `GPU filter then exact ticks differed from the exact answer in ${wrong} windows`);
  console.log(`arrive  ${windows} windows (both modes), ${due} arrivals due, ${flagged} flagged by the GPU: no miss, every list the same as the exact scan`);
}

console.log(`${checks - failures} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
