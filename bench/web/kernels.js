// The parts of the benchmark pages that are not the page: the WGSL kernels, the seeded inputs, the CPU octree builder
// and the f64 reference check. Shared by page.js and nbody.js (in a browser) and by ci_gpu.mjs (in Node on a software
// GPU, in CI), so CI runs the same kernels the benchmarks time. No DOM here.
export const median = (v) => v.slice().sort((a, b) => a - b)[v.length >> 1];
export const vmax = (v) => v.reduce((a, b) => (b > a ? b : a), -Infinity);

export function uniform(count, seed) {
  let s = BigInt.asUintN(64, BigInt(seed));
  const out = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    s ^= BigInt.asUintN(64, s << 13n); s ^= s >> 7n; s ^= BigInt.asUintN(64, s << 17n);
    out[i] = Number(s >> 11n) / 2 ** 53;
  }
  return out;
}
export const SEED_AB = 0x9E3779B97F4A7C15n, SEED_VX = 0x2545F4914F6CDD1Dn, SEED_NB = 0x0123456789ABCDEFn;

export const WGSL_AB = /* wgsl */ `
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
export const WGSL_VX = /* wgsl */ `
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
export const WGSL_NB = /* wgsl */ `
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


// as gpu/nbody_gpu.swift `bodies`: x (3n, f64), m (n)
export function bodies(n, dist = 'cube', offset = 0) {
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
export function buildTree(rel, m, leaf = 16) {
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

export const WGSL_FORCE = /* wgsl */ `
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
export const WGSL_REDUCE = /* wgsl */ `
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
export const WGSL_BH = /* wgsl */ `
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
  loop {
    if (k < 0) { break; }
    let nd = nodes[k];
    if (nd.link.y >= 0) {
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
  acc[i] = vec4f(s, 0.0);
}`;

// f64 reference on sampled bodies: relative max and median, and max over the typical (median) force
export function checkForces(x, m, o, order) {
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
