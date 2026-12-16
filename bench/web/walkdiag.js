// Round 8 diagnostic: why is Chrome's walk of the GPU-built tree (gbo) slow and unsteady above 1e5 bodies?
// Builds the tree once at n (cube), then times the same walk shader on
//   A: the GPU-written buffers (pms, nodes2, rope2), as nbody.js does;
//   B: the same bytes read back and uploaded again with writeBuffer (as the JS-built tree's buffers are);
//   C: B with the nodes renumbered depth-first (pre-order of the relinked walk), bodies unchanged.
// in the order A B C A B C ..., each sample one walk (all passes) submitted and awaited; with timestamp-query, the
// GPU time of each pass too. Address: walkdiag.html?label=diag-chrome&n=1000000&theta=0.7&reps=12
import { makeTreePipelines, makeTree } from './gputree.js';
const q = new URLSearchParams(location.search);
const label = q.get('label') || 'walkdiag', n = Number(q.get('n') || 1000000), theta = Number(q.get('theta') || 0.7);
const reps = Number(q.get('reps') || 12), variants = (q.get('variants') || 'A,B,C').split(',');
const sep = q.get('sep') === '1', prebuild = Number(q.get('prebuild') || 0);
const logEl = document.getElementById('log');
const log = (s) => { logEl.textContent += s + '\n'; console.log(s); };
const now = () => performance.now();
const median = (v) => v.slice().sort((a, b) => a - b)[v.length >> 1];
const result = { label, n, theta, sep, prebuild, userAgent: navigator.userAgent, hidden: document.hidden, samples: {}, gpu: {} };
document.addEventListener('visibilitychange', () => { if (document.hidden) result.hidden = true; });

function uniform(count, seed) {
  let s = BigInt.asUintN(64, BigInt(seed));
  const out = new Float64Array(count);
  for (let i = 0; i < count; i++) { s ^= BigInt.asUintN(64, s << 13n); s ^= s >> 7n; s ^= BigInt.asUintN(64, s << 17n); out[i] = Number(s >> 11n) / 2 ** 53; }
  return out;
}

(async () => {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  const ts = adapter.features.has('timestamp-query');
  const device = await adapter.requestDevice({ requiredFeatures: ts ? ['timestamp-query'] : [],
    requiredLimits: { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxBufferSize: adapter.limits.maxBufferSize } });
  result.timestamp_query = ts;
  log(`${navigator.userAgent}\ntimestamp-query: ${ts}  n ${n}  theta ${theta}`);
  const S = GPUBufferUsage;
  // bodies as nbody.js (cube, re-centred on the mean), f32 pos + mass
  const rad = Math.cbrt(n), u = uniform(6 * n, BigInt.asUintN(64, 0x0123456789ABCDEFn ^ BigInt(n)));
  const pm = new Float32Array(4 * n); let cx = 0, cy = 0, cz = 0, mt = 0;
  const x = new Float64Array(3 * n), m = new Float64Array(n);
  for (let i = 0; i < n; i++) { m[i] = 1 + 0.5 * u[6 * i]; for (let a = 0; a < 3; a++) x[3 * i + a] = (2 * u[6 * i + 1 + a] - 1) * rad; cx += x[3 * i] * m[i]; cy += x[3 * i + 1] * m[i]; cz += x[3 * i + 2] * m[i]; mt += m[i]; }
  cx /= mt; cy /= mt; cz /= mt;
  for (let i = 0; i < n; i++) pm.set([x[3 * i] - cx, x[3 * i + 1] - cy, x[3 * i + 2] - cz, m[i]], 4 * i);
  const inB = device.createBuffer({ size: 16 * n, usage: S.STORAGE | S.COPY_DST }); device.queue.writeBuffer(inB, 0, pm);
  const accB = device.createBuffer({ size: 16 * n, usage: S.STORAGE | S.COPY_SRC });
  const P = makeTreePipelines(device), T = makeTree(device, P, n, inB, accB);
  { const enc = device.createCommandEncoder(); const cp = enc.beginComputePass();
    for (const st of ['keys', 'sort', 'sums', 'nodes', 'relink']) for (const ps of T.stages[st]) { cp.setPipeline(ps.p); cp.setBindGroup(0, ps.g); (ps.ind ? cp.dispatchWorkgroupsIndirect(ps.ind, ps.off) : cp.dispatchWorkgroups(...ps.wg)); }
    cp.end(); device.queue.submit([enc.finish()]); await device.queue.onSubmittedWorkDone(); }
  const rebuild = Number(q.get('rebuild') || 0);
  const nodeBytes = 48 * Math.max(n - 1, 1);
  const read = async (buf, size) => {
    const rb = device.createBuffer({ size, usage: S.MAP_READ | S.COPY_DST });
    const enc = device.createCommandEncoder(); enc.copyBufferToBuffer(buf, 0, rb, 0, size); device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ); const out = rb.getMappedRange().slice(0); rb.unmap(); rb.destroy(); return out;
  };
  if (rebuild > 0) {   // build a fresh tree R times (as nbody.js: all, then stage by stage, then all), hash it, time its walk
    const hash = (ab) => { const w = new Uint32Array(ab); let h = 2166136261 >>> 0; for (let i = 0; i < w.length; i++) h = Math.imul(h ^ w[i], 16777619) >>> 0; return h.toString(16); };
    const qs1 = ts ? device.createQuerySet({ type: 'timestamp', count: 16 }) : null;
    const qb1 = ts ? device.createBuffer({ size: 128, usage: S.QUERY_RESOLVE | S.COPY_SRC }) : null;
    const runStages = async (TT, names, k) => { const enc = device.createCommandEncoder(); const cp = enc.beginComputePass();
      for (let r = 0; r < k; r++) for (const st of names) for (const ps of TT.stages[st]) { cp.setPipeline(ps.p); cp.setBindGroup(0, ps.g); (ps.ind ? cp.dispatchWorkgroupsIndirect(ps.ind, ps.off) : cp.dispatchWorkgroups(...ps.wg)); }
      cp.end(); device.queue.submit([enc.finish()]); await device.queue.onSubmittedWorkDone(); };
    const names = ['keys', 'sort', 'sums', 'nodes', 'relink'];
    result.rebuilds = [];
    for (let r = 0; r < rebuild; r++) {
      const TT = r === 0 ? T : makeTree(device, P, n, inB, accB);
      if (q.get('stages') === '1') for (const st of names) await runStages(TT, [st], 8);
      await runStages(TT, names, 1);
      const nb = await read(TT.nodes2, nodeBytes), rp = await read(TT.rope2, 4 * n), nb1 = new Float32Array(nb);
      let partial = 0; for (let k = 0; k < n - 1; k++) if (nb1[12 * k + 7] < 0) partial++;
      const lowload = Number(q.get('lowload') || 0);   // seconds of tiny awaited submissions (as nbody.js's stage timing)
      if (lowload > 0 && r % 2 === 1) { const w0 = now(); while (now() - w0 < 1000 * lowload) await runStages(TT, ['keys'], 1); }
      const passes = TT.walk(theta), g = [];
      for (let t = 0; t < 5; t++) { const enc = device.createCommandEncoder();
        passes.forEach((ps, i) => { const cp = enc.beginComputePass(ts ? { timestampWrites: { querySet: qs1, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1 } } : undefined); cp.setPipeline(ps.p); cp.setBindGroup(0, ps.g); (ps.ind ? cp.dispatchWorkgroupsIndirect(ps.ind, ps.off) : cp.dispatchWorkgroups(...ps.wg)); cp.end(); });
        if (ts) enc.resolveQuerySet(qs1, 0, 2 * passes.length, qb1, 0);
        const t0 = now(); device.queue.submit([enc.finish()]); await device.queue.onSubmittedWorkDone(); const wall = now() - t0;
        if (ts) { const tt = new BigInt64Array(await read(qb1, 16 * passes.length)); let s2 = 0; for (let i = 0; i < passes.length; i++) s2 += Number(tt[2 * i + 1] - tt[2 * i]) / 1e6; g.push(s2); } else g.push(wall); }
      const row = { r, lowload: (Number(q.get('lowload') || 0) > 0 && r % 2 === 1), nodes_hash: hash(nb), rope_hash: hash(rp), partial, walk_ms: median(g), walk_range: [Math.min(...g), Math.max(...g)] };
      result.rebuilds.push(row); log(JSON.stringify(row));
      if (TT !== T) TT.destroy();
    }
    result.finished = true; await fetch(`/result?name=${label}`, { method: 'POST', body: JSON.stringify(result) }); log('DONE'); return;
  }
  // pms (bodies in Morton order) is gather's pm[vals[k]]; makeTree does not export it, so B and C rebuild it here.
  const vals = new Uint32Array(await read(T.valsA, 4 * n));
  const pmsCPU = new Float32Array(4 * n); for (let k = 0; k < n; k++) pmsCPU.set(pm.subarray(4 * vals[k], 4 * vals[k] + 4), 4 * k);
  const nodesCPU = await read(T.nodes2, nodeBytes), ropeCPU = new Int32Array(await read(T.rope2, 4 * n));
  const up = (data) => { const b = device.createBuffer({ size: data.byteLength, usage: S.STORAGE | S.COPY_DST }); device.queue.writeBuffer(b, 0, data); return b; };
  // B: the same tree uploaded from the CPU
  const pmsB = up(pmsCPU), nodesB = up(new Uint8Array(nodesCPU)), ropeB = up(ropeCPU);
  if (q.get('corrupt') === '1') {   // test of the walk's step cap: every node's rope back to the root, so no walk ends
    const bad = new Int32Array(nodesCPU.slice(0)); for (let k = 0; k < n - 1; k++) bad[12 * k + 8] = 0;
    const W1 = makeWalk(pmsB, up(bad), ropeB), t0 = now();
    const enc = device.createCommandEncoder();
    for (const ps of W1) { const cp = enc.beginComputePass(); cp.setPipeline(ps.p); cp.setBindGroup(0, ps.g); (ps.ind ? cp.dispatchWorkgroupsIndirect(ps.ind, ps.off) : cp.dispatchWorkgroups(...ps.wg)); cp.end(); }
    device.queue.submit([enc.finish()]); await device.queue.onSubmittedWorkDone();
    const o = new Float32Array(await read(accB, 16 * n)); let c = 0; for (let k = 0; k < n; k++) if (o[4 * k + 3] !== 0) c++;
    Object.assign(result, { corrupt_test: true, walk_capped: c, of: n, ms: now() - t0, finished: true });
    log(`corrupted tree: ${c} of ${n} walks hit the cap; the pass ended after ${(now() - t0).toFixed(1)} ms`);
    await fetch(`/result?name=${label}`, { method: 'POST', body: JSON.stringify(result) }); log('DONE'); return;
  }
  // C: renumber nodes in depth-first order of the walk that always opens (link.w = open, link.x = skip)
  const nf = new Float32Array(nodesCPU), ni = new Int32Array(nodesCPU), nn = n - 1;
  const order = new Int32Array(nn).fill(-1), newId = new Int32Array(nn).fill(-1); let cnt = 0;
  { let k = 0, steps = 0;
    while (k !== -1 && steps++ < 8 * n) {
      if (k < -1) { k = ropeCPU[-(k + 2)]; continue; }
      if (newId[k] < 0) { newId[k] = cnt; order[cnt++] = k; }
      const first = ni[12 * k + 9], last = ni[12 * k + 10];
      if (last - first < 16) { k = ni[12 * k + 8]; continue; }
      k = ni[12 * k + 11];
    } }
  for (let k = 0; k < nn; k++) if (newId[k] < 0) { newId[k] = cnt; order[cnt++] = k; }   // nodes the walk never reaches
  const remap = (l) => (l >= 0 ? newId[l] : l);
  const nodesC = new ArrayBuffer(nodeBytes), cf = new Float32Array(nodesC), ci = new Int32Array(nodesC);
  for (let j = 0; j < nn; j++) { const k = order[j]; cf.set(nf.subarray(12 * k, 12 * k + 8), 12 * j);
    ci[12 * j + 8] = remap(ni[12 * k + 8]); ci[12 * j + 9] = ni[12 * k + 9]; ci[12 * j + 10] = ni[12 * k + 10]; ci[12 * j + 11] = remap(ni[12 * k + 11]); }
  const ropeC = ropeCPU.map(remap);
  result.reached_nodes = cnt;
  const nodesCB = up(new Uint8Array(nodesC)), ropeCB = up(ropeC);
  const walkFor = (pmsBuf, nodesBuf, ropeBuf) => makeWalk(pmsBuf, nodesBuf, ropeBuf);
  function makeWalk(pmsBuf, nodesBuf, ropeBuf) {
    const passes = [];
    for (let first = 0; first < n; first += 262144) {
      const ub = device.createBuffer({ size: 16, usage: S.UNIFORM | S.COPY_DST }); const w = new ArrayBuffer(16);
      new Uint32Array(w, 0, 2).set([n, first]); new Float32Array(w, 8, 1)[0] = theta * theta; new Uint32Array(w, 12, 1)[0] = 1; device.queue.writeBuffer(ub, 0, w);
      passes.push({ p: P.walk, g: device.createBindGroup({ layout: P.walk.getBindGroupLayout(0), entries: [pmsBuf, accB, nodesBuf, ub, ropeBuf].map((buffer, binding) => ({ binding, resource: { buffer } })) }), wg: [Math.ceil(Math.min(262144, n - first) / 128)] });
    }
    return passes;
  }
  const W = { A: T.walk(theta), B: walkFor(pmsB, nodesB, ropeB), C: walkFor(pmsB, nodesCB, ropeCB) };
  const qs = ts ? device.createQuerySet({ type: 'timestamp', count: 64 }) : null;
  const qr = ts ? device.createBuffer({ size: 512, usage: S.QUERY_RESOLVE | S.COPY_SRC }) : null;
  const sums = {};
  async function once(v, withTs) {
    if (sep) {   // as nbody.js: one submission per pass, each awaited; GPU time from one query pair per pass
      let wall = 0, gpu = withTs ? 0 : null;
      for (const ps of W[v]) {
        const enc = device.createCommandEncoder();
        const cp = enc.beginComputePass(withTs ? { timestampWrites: { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } } : undefined);
        cp.setPipeline(ps.p); cp.setBindGroup(0, ps.g); (ps.ind ? cp.dispatchWorkgroupsIndirect(ps.ind, ps.off) : cp.dispatchWorkgroups(...ps.wg)); cp.end();
        if (withTs) enc.resolveQuerySet(qs, 0, 2, qr, 0);
        const t0 = now(); device.queue.submit([enc.finish()]); await device.queue.onSubmittedWorkDone(); wall += now() - t0;
        if (withTs) { const t = new BigInt64Array(await read(qr, 16)); gpu += Number(t[1] - t[0]) / 1e6; }
      }
      return { wall, gpu };
    }
    const passes = W[v], enc = device.createCommandEncoder();
    passes.forEach((ps, i) => { const cp = enc.beginComputePass(withTs ? { timestampWrites: { querySet: qs, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1 } } : undefined);
      cp.setPipeline(ps.p); cp.setBindGroup(0, ps.g); (ps.ind ? cp.dispatchWorkgroupsIndirect(ps.ind, ps.off) : cp.dispatchWorkgroups(...ps.wg)); cp.end(); });
    if (withTs) enc.resolveQuerySet(qs, 0, 2 * passes.length, qr, 0);
    const t0 = now(); device.queue.submit([enc.finish()]); await device.queue.onSubmittedWorkDone(); const wall = now() - t0;
    let gpu = null;
    if (withTs) { const t = new BigInt64Array(await read(qr, 16 * passes.length)); gpu = 0; for (let i = 0; i < passes.length; i++) gpu += Number(t[2 * i + 1] - t[2 * i]) / 1e6; }
    return { wall, gpu };
  }
  // check the three agree (same sums up to rounding)
  for (const v of variants) { await once(v, false); sums[v] = new Float32Array(await read(accB, 16 * Math.min(n, 4096))); }
  const ref = sums[variants[0]];
  for (const v of variants) { let d = 0; for (let i = 0; i < ref.length; i++) d = Math.max(d, Math.abs(sums[v][i] - ref[i]) / (Math.abs(ref[i]) + 1e-30)); result[`maxdiff_${v}`] = d; }
  log(`reached ${cnt} of ${nn} nodes; max rel diff vs ${variants[0]}: ${variants.map((v) => result[`maxdiff_${v}`].toExponential(1)).join(' ')}`);
  if (prebuild > 0) {   // as nbody.js times the build stage by stage before the walk
    const all = ['keys', 'sort', 'sums', 'nodes', 'relink'].flatMap((st) => T.stages[st]); const w0 = now();
    while (now() - w0 < 1000 * prebuild) { const enc = device.createCommandEncoder(); const cp = enc.beginComputePass();
      for (let r = 0; r < 4; r++) for (const ps of all) { cp.setPipeline(ps.p); cp.setBindGroup(0, ps.g); (ps.ind ? cp.dispatchWorkgroupsIndirect(ps.ind, ps.off) : cp.dispatchWorkgroups(...ps.wg)); }
      cp.end(); device.queue.submit([enc.finish()]); await device.queue.onSubmittedWorkDone(); }
    log(`ran the build for ${prebuild} s`);
  }
  // warm-up 1 s
  { const w0 = now(); while (now() - w0 < 1000) for (const v of variants) await once(v, false); }
  for (const v of variants) { result.samples[v] = []; result.gpu[v] = []; }
  for (let r = 0; r < reps; r++) for (const v of variants) {
    const a = await once(v, ts); result.samples[v].push(a.wall); if (ts) result.gpu[v].push(a.gpu);
    log(`${r} ${v} wall ${a.wall.toFixed(2)} ms${ts ? `  gpu ${a.gpu.toFixed(2)} ms` : ''}${document.hidden ? ' HIDDEN' : ''}`);
  }
  for (const v of variants) log(`${v}: wall median ${median(result.samples[v]).toFixed(2)} (min ${Math.min(...result.samples[v]).toFixed(2)}, max ${Math.max(...result.samples[v]).toFixed(2)})` + (ts ? `  gpu median ${median(result.gpu[v]).toFixed(2)} (min ${Math.min(...result.gpu[v]).toFixed(2)}, max ${Math.max(...result.gpu[v]).toFixed(2)})` : ''));
  result.finished = true; await fetch(`/result?name=${label}`, { method: 'POST', body: JSON.stringify(result) }); log('DONE');
})().catch(async (e) => { log(`ERROR ${e.stack || e}`); await fetch(`/result?name=${label}`, { method: 'POST', body: JSON.stringify({ ...result, error: String(e), finished: true }) }); });
