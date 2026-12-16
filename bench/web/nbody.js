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
import { makeTreePipelines, makeTree, checkTree } from './gputree.js';
import { median, vmax, bodies as makeBodies, buildTree, WGSL_FORCE, WGSL_REDUCE, WGSL_BH, checkForces } from './kernels.js';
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
const result = { label, dist, offset, userAgent: navigator.userAgent, rows: [], visibility: [{ epoch: Date.now() / 1e3, state: document.visibilityState }] };
let hiddenSince = document.hidden ? now() : null, hiddenAny = false;
document.addEventListener('visibilitychange', () => {
  result.visibility.push({ epoch: Date.now() / 1e3, state: document.visibilityState });
  if (document.hidden) { hiddenSince = now(); hiddenAny = true; }
});
const post = () => fetch(`/result?name=${label}`, { method: 'POST', body: JSON.stringify(result) });

(async () => {
  log(`${navigator.userAgent}  crossOriginIsolated=${self.crossOriginIsolated}`);
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  const L = adapter.limits;
  const device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: L.maxStorageBufferBindingSize, maxBufferSize: L.maxBufferSize } });
  device.lost.then((e) => log(`DEVICE LOST: ${e.message}`));
  result.adapter = { vendor: adapter.info?.vendor, architecture: adapter.info?.architecture, maxBufferSize: L.maxBufferSize };
  const S = GPUBufferUsage;
  const mod = device.createShaderModule({ code: WGSL_FORCE });
  const P = {
    tiled: device.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'tiled' } }),
    split: device.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'split' } }),
    reduce: device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: WGSL_REDUCE }), entryPoint: 'reduce' } }),
    bh: device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: WGSL_BH }), entryPoint: 'bh' } }),
  };
  const TP = makeTreePipelines(device);
  async function submitOne(passes, k = 1) {   // all dispatches in one compute pass (writes are visible between dispatches)
    const enc = device.createCommandEncoder(); const cp = enc.beginComputePass();
    for (let r = 0; r < k; r++) for (const ps of passes) { cp.setPipeline(ps.p); cp.setBindGroup(0, ps.g); cp.dispatchWorkgroups(...ps.wg); }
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
    for (let r = 0; r < k; r++) for (const ps of passes) { const cp = enc.beginComputePass(); cp.setPipeline(ps.p); cp.setBindGroup(0, ps.g); cp.dispatchWorkgroups(...ps.wg); cp.end(); }
    device.queue.submit([enc.finish()]);
    await device.queue.onSubmittedWorkDone();
  }
  async function timePass(run) {   // run(k) submits k passes and waits
    const w0 = now(); while (now() - w0 < 0.2) await run(1);
    const t = async (k) => { const s = now(); await run(k); return now() - s; };
    const t1 = median([await t(1), await t(1), await t(1)]);
    if (t1 >= 0.03) return { s: t1, K: 1 };
    let K = 2;
    for (;;) { const s = await t(K); if (s > 0.03 || K >= 4096) break; K *= s < 0.003 ? 10 : 2; }
    const rows = []; for (let r = 0; r < 5; r++) rows.push(((await t(K)) - (await t(1))) / (K - 1));
    return { s: Math.max(median(rows), 0), K };
  }

  for (const method of methods) {
    let last = null;
    for (const n of sizes) {
      const isGpuTree = method.startsWith('gbo');
      const isBh = method.startsWith('bh') || isGpuTree;
      const work = (k) => (isBh ? k * Math.log2(Math.max(k, 2)) : k * k);
      if (method === 'split' && n > 300000) { result.rows.push({ method, n, skipped: 'above 3e5 the best split is one slice' }); break; }
      if (last && (last.s * work(n)) / work(last.n) > budget) { result.rows.push({ method, n, skipped: `estimated ${((last.s * work(n)) / work(last.n)).toFixed(1)} s > budget` }); log(`${method} ${n} skipped`); break; }
      const sys = await (await fetch('/sysmon')).json();
      if (sys.risky) { result.rows.push({ method, n, stopped: sys }); log(`stopped ${JSON.stringify(sys)}`); break; }
      hiddenAny = document.hidden;
      const { x, m } = makeBodies(n, dist, offset);
      let cx = 0, cy = 0, cz = 0, mt = 0;
      if (method !== 'raw') { for (let i = 0; i < n; i++) { cx += x[3 * i] * m[i]; cy += x[3 * i + 1] * m[i]; cz += x[3 * i + 2] * m[i]; mt += m[i]; } cx /= mt; cy /= mt; cz /= mt; }
      const rel = new Float64Array(3 * n); for (let i = 0; i < n; i++) { rel[3 * i] = x[3 * i] - cx; rel[3 * i + 1] = x[3 * i + 1] - cy; rel[3 * i + 2] = x[3 * i + 2] - cz; }
      const inB = device.createBuffer({ size: 16 * n, usage: S.STORAGE | S.COPY_DST });
      const accB = device.createBuffer({ size: 16 * n, usage: S.STORAGE | S.COPY_SRC });
      const readB = device.createBuffer({ size: 16 * n, usage: S.MAP_READ | S.COPY_DST });
      const pmData = new Float32Array(4 * n);
      let order = null, extra = {}, run, cleanup = [];
      if (isGpuTree) {
        const theta = method === 'gbo' ? 0.5 : Number(method.slice(3));
        for (let i = 0; i < n; i++) pmData.set([rel[3 * i], rel[3 * i + 1], rel[3 * i + 2], m[i]], 4 * i);
        device.queue.writeBuffer(inB, 0, pmData);
        const T = makeTree(device, TP, n, inB, accB); cleanup.push(T);
        const names = ['keys', 'sort', 'sums', 'nodes', 'relink'], all = names.flatMap((st) => T.stages[st]);
        const tb = await timePass((k) => submitOne(all, k));
        extra.theta = theta; extra.tree_build_ms_gpu = tb.s * 1e3; extra.build_K = tb.K; extra.dispatches = all.length; extra.build_stages_ms = {};
        for (const st of names) extra.build_stages_ms[st] = (await timePass((k) => submitOne(T.stages[st], k))).s * 1e3;
        await submitOne(all);
        const vals = new Uint32Array(await readBuf(T.valsA, 4 * n));
        extra.check = checkTree(new Uint32Array(await readBuf(T.keysA, 4 * n)), vals, await readBuf(T.nodes2, 48 * Math.max(n - 1, 1)), new Int32Array(await readBuf(T.rope2, 4 * n)), m);
        order = vals;
        const passes = T.walk(theta);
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
      const enc = device.createCommandEncoder(); enc.copyBufferToBuffer(accB, 0, readB, 0, 16 * n); device.queue.submit([enc.finish()]);
      await readB.mapAsync(GPUMapMode.READ); const o = new Float32Array(readB.getMappedRange().slice(0)); readB.unmap();
      const acc = checkForces(rel, m, o, order);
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
