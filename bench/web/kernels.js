// The parts of page.js that are not the page: its WGSL kernels and seeded inputs. Shared by page.js (in a browser)
// and ci_gpu.mjs (in Node on a software GPU, in CI), so CI runs the same kernels the benchmarks time. No DOM here.
// nbody.js and gputree.js are run as they stand, by ci_gpu.mjs loading the page.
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

