// Round 17: SRKit's exact arrival decision on the GPU, in WGSL, in 32-bit limbs, checked bytewise against SRKit.
//
//     (cd bench && cargo run --release --bin srkit-clocks -- vectors /tmp/clocks.bin)
//     (cd bench/web && npm ci && node clocks_gpu.mjs /tmp/clocks.bin)              # check every vector
//     (cd bench/web && node clocks_gpu.mjs /tmp/clocks.bin --time 100000)         # and time a scan of 10^5 events
//
// WGSL has no 64-bit integer, so every timestamp is 2N little-endian u32 limbs (12 to 32), every grid coordinate is
// four limbs of an i128 in two's complement, and a 32 x 32 -> 64-bit product is built from 16-bit halves. The steps
// are those of bench/src/clocks.rs (`port`), which is checked against SRKit in Rust; here the GPU's codes are compared
// word for word with SRKit's own (the vector file's expected codes). In CI this runs on Mesa's lavapipe through Dawn
// (the `webgpu` package): the same WGSL, executed by a software GPU, so the check is real and the timings are not.
// On a Mac the same command runs on the GPU through Metal.
//
// Two kernels share the code: `pairs` (each item its own emission, now and dx) and `scan` (stored events, each an
// emission tick and a source on the grid, against one receiver's tick and grid position: one frame's question
// "which events' light has reached me?"). Output: one code per item (bench/src/clocks.rs). Exits non-zero on any
// difference.
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const path = args[0];
const timeAt = args.indexOf('--time');
const timeN = timeAt >= 0 ? Number(args[timeAt + 1] || 1e5) : 0;
if (!path) { console.error('usage: node clocks_gpu.mjs VECTORS [--time N]'); process.exit(2); }

// ---- WGSL, generated for L limbs ----
function mulFn(a, b) {
  return `fn mul_${a}_${b}(x: array<u32, ${a}>, y: array<u32, ${b}>) -> array<u32, ${a + b}> {
  var p = x; var q = y; var r: array<u32, ${a + b}>;
  for (var i = 0u; i < ${a}u; i++) {
    var carry = 0u;
    for (var j = 0u; j < ${b}u; j++) {
      let m = mul32(p[i], q[j]);
      let t = r[i + j] + m.x; let c1 = select(0u, 1u, t < m.x);
      let t2 = t + carry; let c2 = select(0u, 1u, t2 < t);
      r[i + j] = t2; carry = m.y + c1 + c2;
    }
    r[i + ${b}u] = carry;
  }
  return r;
}`;
}
function cmpFn(k) {
  return `fn cmp_${k}(x: array<u32, ${k}>, y: array<u32, ${k}>) -> i32 {
  var p = x; var q = y;
  for (var i = ${k - 1}i; i >= 0i; i--) {
    if (p[i] != q[i]) { return select(-1i, 1i, p[i] > q[i]); }
  }
  return 0i;
}`;
}

export function wgsl(L) {
  return /* wgsl */ `
// SRKit exact arrival decision, ${32 * L}-bit clocks (bench/web/clocks_gpu.mjs, round 17)
@group(0) @binding(0) var<storage, read> prm: array<u32>;       // n, f (2), c g (2); scan: now (L), receiver (12)
@group(0) @binding(1) var<storage, read> items: array<u32>;
@group(0) @binding(2) var<storage, read_write> codes: array<u32>;

// a b as (low, high), from 16-bit halves
fn mul32(a: u32, b: u32) -> vec2<u32> {
  let a0 = a & 0xffffu; let a1 = a >> 16u; let b0 = b & 0xffffu; let b1 = b >> 16u;
  let p00 = a0 * b0; let p01 = a0 * b1; let p10 = a1 * b0; let p11 = a1 * b1;
  let mid = (p00 >> 16u) + (p01 & 0xffffu) + (p10 & 0xffffu);
  return vec2<u32>((p00 & 0xffffu) | (mid << 16u), p11 + (p01 >> 16u) + (p10 >> 16u) + (mid >> 16u));
}
${mulFn(5, 2)}
${mulFn(6, 2)}
${mulFn(6, 6)}
${mulFn(4, 4)}
${mulFn(2, 2)}
${mulFn(8, 4)}
${cmpFn(8)}
${cmpFn(12)}

// add b (k limbs, k <= 8) into a (8 limbs); the callers leave room for every carry
fn add8(a: array<u32, 8>, b: array<u32, 8>) -> array<u32, 8> {
  var r: array<u32, 8>; var p = a; var q = b; var carry = 0u;
  for (var i = 0u; i < 8u; i++) {
    let t = p[i] + q[i]; let c1 = select(0u, 1u, t < q[i]);
    let t2 = t + carry; let c2 = select(0u, 1u, t2 < t);
    r[i] = t2; carry = c1 + c2;
  }
  return r;
}

// |v| of a two's-complement i128 in four limbs
fn magnitude(v: array<u32, 4>) -> array<u32, 4> {
  var m = v;
  if ((m[3] >> 31u) == 1u) {
    var carry = 1u;
    for (var i = 0u; i < 4u; i++) { let s = ~m[i] + carry; carry = select(0u, 1u, s < carry); m[i] = s; }
  }
  return m;
}

// order code (0 spacelike, 1 null, 2 timelike) for |t - e| (low six limbs, any higher set) and |dx|
fn decide(d: array<u32, 6>, high: bool, mx: array<u32, 4>, my: array<u32, 4>, mz: array<u32, 4>) -> u32 {
  if (high) { return 2u; }                                     // |t - e| >= 2^192 > f |dx|_1
  let f = array<u32, 2>(prm[1], prm[2]);
  let speed = array<u32, 2>(prm[3], prm[4]);
  var l1: array<u32, 8>;
  var ax: array<u32, 8>; var ay: array<u32, 8>; var az: array<u32, 8>;
  for (var i = 0u; i < 4u; i++) { ax[i] = mx[i]; ay[i] = my[i]; az[i] = mz[i]; }
  l1 = add8(add8(ax, ay), az);                                 // < 2^129
  let bound = mul_5_2(array<u32, 5>(l1[0], l1[1], l1[2], l1[3], l1[4]), f);   // f |dx|_1 < 2^169
  let lhs = mul_6_2(d, speed);                                 // c g |t - e|
  var b8: array<u32, 8>;
  for (var i = 0u; i < 7u; i++) { b8[i] = bound[i]; }
  if (cmp_8(lhs, b8) > 0i) { return 2u; }
  let l6 = array<u32, 6>(lhs[0], lhs[1], lhs[2], lhs[3], lhs[4], lhs[5]);
  let left = mul_6_6(l6, l6);                                  // (c g |t - e|)^2 < 2^338
  let sx = mul_4_4(mx, mx); let sy = mul_4_4(my, my); let sz = mul_4_4(mz, mz);
  let sum = add8(add8(sx, sy), sz);                            // |dx|^2 < 2^256
  let f2 = mul_2_2(f, f);
  let right = mul_8_4(sum, f2);                                // f^2 |dx|^2 < 2^336
  return u32(cmp_12(left, right) + 1i);
}

// the full code for emission e, now t and |dx|
fn code(e: array<u32, ${L}>, t: array<u32, ${L}>, mx: array<u32, 4>, my: array<u32, 4>, mz: array<u32, 4>) -> u32 {
  var d: array<u32, ${L}>; var p = e; var q = t; var borrow = 0u;
  for (var i = 0u; i < ${L}u; i++) {
    let s1 = q[i] - p[i]; let b1 = select(0u, 1u, q[i] < p[i]);
    let s2 = s1 - borrow; let b2 = select(0u, 1u, s1 < borrow);
    d[i] = s2; borrow = b1 | b2;
  }
  let later = borrow == 0u;
  if (!later) {                                                // e - t, by two's-complement negation
    var carry = 1u;
    for (var i = 0u; i < ${L}u; i++) { let s = ~d[i] + carry; carry = select(0u, 1u, s < carry); d[i] = s; }
  }
  var high = 0u;
  for (var i = 6u; i < ${L}u; i++) { high = high | d[i]; }
  let order = decide(array<u32, 6>(d[0], d[1], d[2], d[3], d[4], d[5]), high != 0u, mx, my, mz);
  return order | select(0u, 4u, later && order > 0u);
}

fn load4(base: u32) -> array<u32, 4> { return array<u32, 4>(items[base], items[base + 1u], items[base + 2u], items[base + 3u]); }

@compute @workgroup_size(64)
fn pairs(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x + gid.y * 65535u * 64u;
  if (i >= prm[0]) { return; }
  let base = i * ${2 * L + 12}u;
  var e: array<u32, ${L}>; var t: array<u32, ${L}>;
  for (var k = 0u; k < ${L}u; k++) { e[k] = items[base + k]; t[k] = items[base + ${L}u + k]; }
  let dx = base + ${2 * L}u;
  codes[i] = code(e, t, magnitude(load4(dx)), magnitude(load4(dx + 4u)), magnitude(load4(dx + 8u)));
}

@compute @workgroup_size(64)
fn scan(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x + gid.y * 65535u * 64u;
  if (i >= prm[0]) { return; }
  let base = i * ${L + 12}u;
  var e: array<u32, ${L}>; var t: array<u32, ${L}>;
  for (var k = 0u; k < ${L}u; k++) { e[k] = items[base + k]; t[k] = prm[5u + k]; }
  // receiver - source per axis, sign-extended to five limbs; it overflows when the top limb is not the sign
  var m: array<array<u32, 4>, 3>;
  var bad = 0u;
  for (var a = 0u; a < 3u; a++) {
    let rb = 5u + ${L}u + 4u * a;
    let sb = base + ${L}u + 4u * a;
    var r5 = array<u32, 5>(prm[rb], prm[rb + 1u], prm[rb + 2u], prm[rb + 3u], 0u - (prm[rb + 3u] >> 31u));
    var s5 = array<u32, 5>(items[sb], items[sb + 1u], items[sb + 2u], items[sb + 3u], 0u - (items[sb + 3u] >> 31u));
    var dd: array<u32, 5>; var borrow = 0u;
    for (var k = 0u; k < 5u; k++) {
      let s1 = r5[k] - s5[k]; let b1 = select(0u, 1u, r5[k] < s5[k]);
      let s2 = s1 - borrow; let b2 = select(0u, 1u, s1 < borrow);
      dd[k] = s2; borrow = b1 | b2;
    }
    bad = bad | (dd[4] ^ (0u - (dd[3] >> 31u)));
    m[a] = magnitude(array<u32, 4>(dd[0], dd[1], dd[2], dd[3]));
  }
  if (bad != 0u) { codes[i] = 8u; return; }
  codes[i] = code(e, t, m[0], m[1], m[2]);
}
`;
}

// ---- run ----
const { create, globals } = await import('webgpu');
Object.assign(globalThis, globals);
// Dawn lives only while the object from create() is referenced (the webgpu package's README, "Lifetime"), so keep it
// on globalThis. Held only by a const, V8 collected it mid-run on an Apple M5 Max (Metal) after large allocations
// (1,024-bit scans of 3 x 10^5 events and more), and Dawn crashed in InstanceBase::ProcessEvents (use after free,
// exit 139). Lavapipe in CI never hit it.
const gpu = (globalThis.__srkitGpu = create([]));
const adapter = await gpu.requestAdapter();
if (!adapter) { console.error('no WebGPU adapter'); process.exit(1); }
const device = await adapter.requestDevice({
  requiredLimits: {
    maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
    maxBufferSize: adapter.limits.maxBufferSize,
  },
});
let gpuError = null;
device.onuncapturederror = (ev) => { gpuError = ev.error.message; };
const info = adapter.info || {};
console.log(`adapter: ${[info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(' / ') || 'unknown'}`);

const pipes = new Map();
function pipeline(L, kind) {
  const key = `${L}/${kind}`;
  if (!pipes.has(key)) {
    const module = device.createShaderModule({ code: wgsl(L) });
    pipes.set(key, device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: kind } }));
  }
  return pipes.get(key);
}
function storage(words, usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST) {
  const b = device.createBuffer({ size: Math.max(16, words.byteLength), usage });
  device.queue.writeBuffer(b, 0, words);
  return b;
}
// one dispatch; returns the codes (and the time from submit to done, ms)
async function run(L, kind, prm, items, n, timed = false) {
  const pipe = pipeline(L, kind === 0 ? 'pairs' : 'scan');
  const pb = storage(prm), ib = storage(items);
  const ob = device.createBuffer({ size: Math.max(16, n * 4), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const rb = device.createBuffer({ size: Math.max(16, n * 4), usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const bind = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [pb, ib, ob].map((buffer, binding) => ({ binding, resource: { buffer } })) });
  const groups = Math.ceil(n / 64);
  const dispatch = () => {
    const enc = device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(pipe); pass.setBindGroup(0, bind);
    pass.dispatchWorkgroups(Math.min(groups, 65535), Math.ceil(groups / 65535));
    pass.end();
    return enc;
  };
  // warm, then timed passes without read-back
  let ms = NaN;
  if (timed) {
    device.queue.submit([dispatch().finish()]); await device.queue.onSubmittedWorkDone();
    ms = Infinity;
    for (let k = 0; k < 5; k++) {
      const t0 = performance.now();
      device.queue.submit([dispatch().finish()]); await device.queue.onSubmittedWorkDone();
      ms = Math.min(ms, performance.now() - t0);
    }
  }
  const enc = dispatch();
  enc.copyBufferToBuffer(ob, 0, rb, 0, n * 4);
  device.queue.submit([enc.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const out = new Uint32Array(rb.getMappedRange().slice(0));
  rb.unmap();
  [pb, ib, ob, rb].forEach((b) => b.destroy());
  return { out, ms };
}

const buf = readFileSync(path);
const w = new Uint32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
let pos = 0;
const take = (k) => { const v = w.subarray(pos, pos + k); pos += k; return v; };
const [magic, version, nsets] = take(3);
if (magic !== 0x4b435253 || version !== 1) { console.error('not a version-1 vector file'); process.exit(1); }
let items = 0, bad = 0;
const perWidth = {};
for (let s = 0; s < nsets; s++) {
  const [kind, L, f0, f1, s0, s1, n] = take(7);
  const frame = kind === 1 ? take(L + 12) : new Uint32Array(0);
  const stride = kind === 0 ? 2 * L + 12 : L + 12;
  const it = take(n * stride);
  const want = take(n);
  const prm = new Uint32Array([n, f0, f1, s0, s1, ...frame]);
  const { out } = await run(L, kind, prm, it, n);
  let diff = 0, first = -1;
  for (let k = 0; k < n; k++) if (out[k] !== want[k]) { diff++; if (first < 0) first = k; }
  items += n; bad += diff;
  const key = `${32 * L} bits ${kind === 0 ? 'pairs' : 'scan'}`;
  perWidth[key] = (perWidth[key] || 0) + n;
  if (diff) console.error(`FAIL set ${s} (${key}, f ${f0 + f1 * 2 ** 32}, c g ${s0 + s1 * 2 ** 32}): ${diff} of ${n} differ, first item ${first}: GPU ${out[first]}, SRKit ${want[first]}`);
}
if (gpuError) { console.error(`GPU error: ${gpuError}`); bad++; }
console.log(Object.entries(perWidth).map(([k, v]) => `${k}: ${v}`).join('; '));
console.log(`${nsets} sets, ${items} items: ${bad === 0 ? 'every GPU code is bytewise equal to SRKit\'s' : `${bad} differ`}`);

// ---- optional timing: a scan of timeN events at 384 and 1,024 bits, the first scan set of each width repeated ----
if (timeN && bad === 0) {
  pos = 3;
  const seen = new Set();
  for (let s = 0; s < nsets; s++) {
    const [kind, L, f0, f1, s0, s1, n] = take(7);
    const frame = kind === 1 ? take(L + 12) : new Uint32Array(0);
    const stride = kind === 0 ? 2 * L + 12 : L + 12;
    const it = take(n * stride); const want = take(n);
    if (kind !== 1 || seen.has(L) || n < 100) continue;
    seen.add(L);
    const big = new Uint32Array(timeN * stride);
    for (let k = 0; k < timeN; k++) big.set(it.subarray((k % n) * stride, (k % n + 1) * stride), k * stride);
    const prm = new Uint32Array([timeN, f0, f1, s0, s1, ...frame]);
    const { out, ms } = await run(L, 1, prm, big, timeN, true);
    // the large scan is checked too: item k repeats item k mod n, whose code SRKit gave
    let diff = 0, first = -1;
    for (let k = 0; k < timeN; k++) if (out[k] !== want[k % n]) { diff++; if (first < 0) first = k; }
    if (diff) { bad += diff; console.error(`FAIL scan of ${timeN} events at ${32 * L} bits: ${diff} differ, first item ${first}: GPU ${out[first]}, SRKit ${want[first % n]}`); }
    console.log(`time: scan of ${timeN} events at ${32 * L} bits: ${ms.toFixed(2)} ms a dispatch, ${(ms * 1e6 / timeN).toFixed(2)} ns/event (no read-back); codes ${diff ? `${diff} differ` : 'bytewise equal to SRKit\'s'}`);
  }
  if (gpuError) { console.error(`GPU error: ${gpuError}`); bad++; }
}
process.exit(bad ? 1 : 0);
