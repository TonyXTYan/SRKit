// Round 8 in the browser: the Barnes-Hut tree built on the GPU in WebGPU, as gpu/nbody_gpu.swift's `gbo`.
// Passes: bounds (workgroup min/max, then atomics) -> 30-bit Morton codes -> radix sort (4 passes of 8 bits: a
// digit histogram per block of 256 keys, a prefix sum, a stable scatter) -> gather into Morton order and exact
// fixed-point prefix sums of mass and mass x position -> Karras binary radix tree -> relink (links skip partial
// octree cells, so the walk sees only full cells, leaves of last - first < leaf (default 4) and single bodies).
// Two changes from Metal: WGSL has no 64-bit integers, so the sums are u32 pairs with a carry; and SIMD-group ballots
// are an optional feature (`subgroups`), so the scatter ranks keys within a workgroup by eight one-bit splits.

const ROOT = /* wgsl */ `
fn unordf(b: i32) -> f32 { return bitcast<f32>(select(b ^ 0x7fffffff, b, b >= 0)); }
// root cube: centre (xyz) and half side (w)
fn rootBox() -> vec4f {
  let lo = vec3f(unordf(bb[0]), unordf(bb[1]), unordf(bb[2]));
  let hi = vec3f(unordf(bb[3]), unordf(bb[4]), unordf(bb[5]));
  let e = hi - lo;
  return vec4f(0.5 * (lo + hi), 0.5 * max(e.x, max(e.y, e.z)) * 1.0001 + 1e-30);
}`;
const I64 = /* wgsl */ `
fn add64(a: vec2u, b: vec2u) -> vec2u { let lo = a.x + b.x; return vec2u(lo, a.y + b.y + select(0u, 1u, lo < a.x)); }
fn sub64(a: vec2u, b: vec2u) -> vec2u { return vec2u(a.x - b.x, a.y - b.y - select(0u, 1u, a.x < b.x)); }
fn mul64(a: u32, b: u32) -> vec2u {
  let al = a & 0xffffu; let ah = a >> 16u; let bl = b & 0xffffu; let bh = b >> 16u;
  let lh = al * bh; let hl = ah * bl;
  var r = vec2u(al * bl, ah * bh);
  r = add64(r, vec2u(lh << 16u, lh >> 16u));
  return add64(r, vec2u(hl << 16u, hl >> 16u));
}
fn smul64(m: u32, x: i32) -> vec2u { let p = mul64(m, u32(abs(x))); return select(p, sub64(vec2u(0u), p), x < 0); }
fn tof(a: vec2u) -> f32 { return f32(bitcast<i32>(a.y)) * 4294967296.0 + f32(a.x); }`;
const U = 'struct U { n: u32, a: u32, b: u32, c: u32 };';

const SRC = {
  binit: `@group(0) @binding(0) var<storage, read_write> bb: array<i32>;
@compute @workgroup_size(8) fn main(@builtin(local_invocation_index) i: u32) {
  if (i < 3u) { bb[i] = 0x7fffffff; } else if (i < 6u) { bb[i] = i32(0x80000000u); } }`,
  bounds: `${U}
@group(0) @binding(0) var<storage, read> pm: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> bb: array<atomic<i32>>;
@group(0) @binding(2) var<uniform> u: U;
var<workgroup> wlo: array<vec3f, 256>; var<workgroup> whi: array<vec3f, 256>;
fn ordf(f: f32) -> i32 { let b = bitcast<i32>(f); return select(b ^ 0x7fffffff, b, b >= 0); }
@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) lid: u32) {
  let p = pm[min(g.x, u.n - 1u)].xyz;
  wlo[lid] = p; whi[lid] = p;
  workgroupBarrier();
  for (var s = 128u; s > 0u; s >>= 1u) {
    if (lid < s) { wlo[lid] = min(wlo[lid], wlo[lid + s]); whi[lid] = max(whi[lid], whi[lid + s]); }
    workgroupBarrier();
  }
  if (lid == 0u) {
    let lo = wlo[0]; let hi = whi[0];
    atomicMin(&bb[0], ordf(lo.x)); atomicMin(&bb[1], ordf(lo.y)); atomicMin(&bb[2], ordf(lo.z));
    atomicMax(&bb[3], ordf(hi.x)); atomicMax(&bb[4], ordf(hi.y)); atomicMax(&bb[5], ordf(hi.z));
  } }`,
  morton: `${U}
@group(0) @binding(0) var<storage, read> pm: array<vec4f>;
@group(0) @binding(1) var<storage, read> bb: array<i32>;
@group(0) @binding(2) var<storage, read_write> keys: array<u32>;
@group(0) @binding(3) var<storage, read_write> vals: array<u32>;
@group(0) @binding(4) var<uniform> u: U;
${ROOT}
fn spread3(w: u32) -> u32 {
  var v = w & 1023u;
  v = (v | (v << 16u)) & 0x030000FFu; v = (v | (v << 8u)) & 0x0300F00Fu;
  v = (v | (v << 4u)) & 0x030C30C3u; v = (v | (v << 2u)) & 0x09249249u; return v; }
@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= u.n) { return; }
  let r = rootBox();
  let q = clamp(floor((pm[i].xyz - (r.xyz - r.w)) * (1024.0 / (2.0 * r.w))), vec3f(0.0), vec3f(1023.0));
  keys[i] = (spread3(u32(q.x)) << 2u) | (spread3(u32(q.y)) << 1u) | spread3(u32(q.z));
  vals[i] = i; }`,
  // u: n, shift, blocks
  hist: `${U}
@group(0) @binding(0) var<storage, read> keys: array<u32>;
@group(0) @binding(1) var<storage, read_write> hist: array<u32>;
@group(0) @binding(2) var<uniform> u: U;
var<workgroup> cnt: array<atomic<u32>, 256>;
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) lid: u32) {
  atomicStore(&cnt[lid], 0u);
  workgroupBarrier();
  let k = w.x * 256u + lid;
  if (k < u.n) { atomicAdd(&cnt[(keys[k] >> u.a) & 255u], 1u); }
  workgroupBarrier();
  hist[lid * u.b + w.x] = atomicLoad(&cnt[lid]); }`,
  scatter: `${U}
@group(0) @binding(0) var<storage, read> kin: array<u32>;
@group(0) @binding(1) var<storage, read> vin: array<u32>;
@group(0) @binding(2) var<storage, read_write> kout: array<u32>;
@group(0) @binding(3) var<storage, read_write> vout: array<u32>;
@group(0) @binding(4) var<storage, read> hist: array<u32>;
@group(0) @binding(5) var<uniform> u: U;
var<workgroup> sk: array<u32, 256>; var<workgroup> sv: array<u32, 256>;
var<workgroup> sc: array<u32, 256>; var<workgroup> start: array<u32, 256>;
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) lid: u32) {
  let k = w.x * 256u + lid;
  let ok = k < u.n;
  sk[lid] = select(0xffffffffu, kin[min(k, u.n - 1u)], ok);   // past the end: digit 255, sorts after real 255s
  sv[lid] = select(0xffffffffu, vin[min(k, u.n - 1u)], ok);
  workgroupBarrier();
  for (var b = 0u; b < 8u; b++) {                      // stable split on each bit of the digit
    let key = sk[lid]; let val = sv[lid];
    let f = (key >> (u.a + b)) & 1u;
    sc[lid] = 1u - f;
    workgroupBarrier();
    for (var off = 1u; off < 256u; off <<= 1u) {
      var t = 0u; if (lid >= off) { t = sc[lid - off]; }
      workgroupBarrier(); sc[lid] += t; workgroupBarrier();
    }
    let zerosBefore = sc[lid] - (1u - f); let zeros = sc[255];
    workgroupBarrier();
    let pos = select(zerosBefore, zeros + lid - zerosBefore, f == 1u);
    sk[pos] = key; sv[pos] = val;
    workgroupBarrier();
  }
  let d = (sk[lid] >> u.a) & 255u;
  if (lid == 0u || ((sk[lid - 1u] >> u.a) & 255u) != d) { start[d] = lid; }
  workgroupBarrier();
  if (sv[lid] != 0xffffffffu) {
    let dst = hist[d * u.b + w.x] + lid - start[d];
    kout[dst] = sk[lid]; vout[dst] = sv[lid];
  } }`,
  gather: `${U}
@group(0) @binding(0) var<storage, read> pm: array<vec4f>;
@group(0) @binding(1) var<storage, read> vals: array<u32>;
@group(0) @binding(2) var<storage, read> bb: array<i32>;
@group(0) @binding(3) var<storage, read_write> pms: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> q: array<vec2u>;
@group(0) @binding(5) var<uniform> u: U;
${ROOT}
${I64}
@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) g: vec3u) {
  let k = g.x; let n = u.n; if (k > n) { return; }
  let n1 = n + 1u;
  if (k == n) { q[k] = vec2u(0u); q[n1 + k] = vec2u(0u); q[2u * n1 + k] = vec2u(0u); q[3u * n1 + k] = vec2u(0u); return; }
  let p = pm[vals[k]];
  pms[k] = p;
  let r = rootBox();
  let v = (p.xyz - r.xyz) / r.w;
  let qm = u32(round(p.w * 65536.0));
  q[k] = vec2u(qm, 0u);
  q[n1 + k] = smul64(qm, i32(round(v.x * 1048576.0)));
  q[2u * n1 + k] = smul64(qm, i32(round(v.y * 1048576.0)));
  q[3u * n1 + k] = smul64(qm, i32(round(v.z * 1048576.0))); }`,
  nodes: `${U}
struct Node { com_m: vec4f, box: vec4f, link: vec4i };
@group(0) @binding(0) var<storage, read> code: array<u32>;
@group(0) @binding(1) var<storage, read> q: array<vec2u>;
@group(0) @binding(2) var<storage, read> bb: array<i32>;
@group(0) @binding(3) var<storage, read_write> nodes: array<Node>;
@group(0) @binding(4) var<storage, read_write> rope: array<i32>;
@group(0) @binding(5) var<uniform> u: U;
${ROOT}
${I64}
fn compact3(w: u32) -> u32 {
  var v = w & 0x09249249u;
  v = (v ^ (v >> 2u)) & 0x030C30C3u; v = (v ^ (v >> 4u)) & 0x0300F00Fu;
  v = (v ^ (v >> 8u)) & 0xFF0000FFu; v = (v ^ (v >> 16u)) & 0x000003FFu; return v; }
fn delta(i: i32, j: i32) -> i32 {
  let n = i32(u.n);
  if (j < 0 || j >= n) { return -1; }
  let a = code[i]; let b = code[j];
  if (a == b) { return 32 + i32(countLeadingZeros(u32(i) ^ u32(j))); }
  return i32(countLeadingZeros(a ^ b)); }
fn dirOf(i: i32) -> i32 { return select(-1, 1, delta(i, i + 1) > delta(i, i - 1)); }
fn ropeOf(b: i32) -> i32 {
  let n = i32(u.n);
  if (b >= n - 1) { return -1; }
  let c = b + 1;
  if (c <= n - 2 && dirOf(c) > 0) { return c; }
  return -(c + 2); }
@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = i32(u.n); let i = i32(g.x);
  if (i >= n) { return; }
  rope[i] = ropeOf(i);
  if (i >= n - 1) { return; }
  let d = dirOf(i);
  let dmin = delta(i, i - d);
  var lmax = 2;
  loop { if (delta(i, i + lmax * d) <= dmin) { break; } lmax *= 2; }
  var l = 0;
  for (var t = lmax / 2; t >= 1; t /= 2) { if (delta(i, i + (l + t) * d) > dmin) { l += t; } }
  let j = i + l * d;
  let dn = delta(i, j);
  var s = 0; var t = l;
  loop { t = (t + 1) / 2; if (delta(i, i + (s + t) * d) > dn) { s += t; } if (t <= 1) { break; } }
  let gm = i + s * d + min(d, 0);
  let first = min(i, j); let last = max(i, j);
  let left = select(gm, -(gm + 2), first == gm);
  let lev = min((min(dn, 32) - 2) / 3, 10);
  let cell = code[first] >> u32(30 - 3 * lev);
  let r = rootBox();
  let side = 2.0 * r.w / f32(1u << u32(lev));
  let idx = vec3f(f32(compact3(cell >> 2u)), f32(compact3(cell >> 1u)), f32(compact3(cell)));
  let bc = (r.xyz - r.w) + (idx + 0.5) * side;
  let n1 = u32(n) + 1u; let f = u32(first); let e = u32(last) + 1u;
  let M = tof(sub64(q[e], q[f]));
  let X = tof(sub64(q[n1 + e], q[n1 + f]));
  let Y = tof(sub64(q[2u * n1 + e], q[2u * n1 + f]));
  let Z = tof(sub64(q[3u * n1 + e], q[3u * n1 + f]));
  let com = r.xyz + r.w * vec3f(X, Y, Z) / (M * 1048576.0);
  let dpar = max(delta(first - 1, first), delta(last, last + 1));
  let parentBits = select(min(dpar, 32) - 2, -1, dpar < 0);
  let full = parentBits < 3 * lev;
  nodes[i] = Node(vec4f(com, M / 65536.0), vec4f(bc, select(-0.5 * side, 0.5 * side, full)), vec4i(ropeOf(last), first, last, left)); }`,
  relink: `${U}
struct Node { com_m: vec4f, box: vec4f, link: vec4i };
@group(0) @binding(0) var<storage, read> nodes: array<Node>;
@group(0) @binding(1) var<storage, read> rope: array<i32>;
@group(0) @binding(2) var<storage, read_write> nodes2: array<Node>;
@group(0) @binding(3) var<storage, read_write> rope2: array<i32>;
@group(0) @binding(4) var<uniform> u: U;
fn skip(k0: i32) -> i32 {   // at most 128 steps (deeper than any tree here); stopping early only trims less
  var k = k0;
  for (var t = 0; t < 128; t++) {
    if (k < 0) { break; }
    let nd = nodes[k];
    if (nd.link.z - nd.link.y < LEAFN || nd.box.w >= 0.0) { break; }
    k = nd.link.w;
  }
  return k; }
@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = i32(u.n); let i = i32(g.x);
  if (i >= n) { return; }
  rope2[i] = skip(rope[i]);
  if (i >= n - 1) { return; }
  var nd = nodes[i];
  nd.link.x = skip(nd.link.x); nd.link.w = skip(nd.link.w);
  nodes2[i] = nd; }`,
  walk: `struct Node { com_m: vec4f, box: vec4f, link: vec4i };
struct Bh { n: u32, first: u32, theta2: f32, pad: u32 };   // pad: softening squared of body-body pairs, as f32 bits
@group(0) @binding(0) var<storage, read> pm: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> acc: array<vec4f>;
@group(0) @binding(2) var<storage, read> nodes: array<Node>;
@group(0) @binding(3) var<uniform> a: Bh;
@group(0) @binding(4) var<storage, read> rope: array<i32>;
@compute @workgroup_size(128) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = a.first + g.x; if (i >= a.n) { return; }
  let p = pm[i].xyz;
  var s = vec3f(0.0);
  var k = 0;
  // Step cap as nbody.js's bh: a correct walk takes < 2n steps; past 4n + 8 it stops and acc.w = 1 flags it.
  var steps = 0u; let cap = 4u * a.n + 8u; var capped = 0.0;
  loop {
    if (k == -1) { break; }
    steps++; if (steps > cap) { capped = 1.0; break; }
    if (k < -1) {
      let j = -(k + 2);
      let q = pm[j]; let d = q.xyz - p; let r2 = dot(d, d); let inv = inverseSqrt(r2 + bitcast<f32>(a.pad));
      s += d * select(0.0, q.w * inv * inv * inv, r2 > 0.0);
      k = rope[j]; continue;
    }
    let nd = nodes[k];
    // Round 10: the "far enough" test first, small nodes included (testing "small" first summed far leaves body by
    // body); a small node not used whole is summed body by body; a partial cell (box.w < 0) is never used whole.
    let small = nd.link.z - nd.link.y < LEAFN;
    let hw = abs(nd.box.w);
    let d = nd.com_m.xyz - p; let r2 = dot(d, d); let side = 2.0 * hw;
    let o = abs(p - nd.box.xyz);
    let inside = max(o.x, max(o.y, o.z)) <= hw;
    if (nd.box.w >= 0.0 && !inside && side * side < a.theta2 * r2) {
      let inv = inverseSqrt(r2); s += d * (nd.com_m.w * inv * inv * inv); k = nd.link.x;
    } else if (small) {
      // at most LEAFN bodies by the test above, and WGSL keeps every read in bounds, so no clamp (one cost 25 % in Chrome)
      for (var b = nd.link.y; b <= nd.link.z; b++) {
        let q = pm[b]; let dd = q.xyz - p; let rr2 = dot(dd, dd); let inv = inverseSqrt(rr2 + bitcast<f32>(a.pad));
        s += dd * select(0.0, q.w * inv * inv * inv, rr2 > 0.0);
      }
      k = nd.link.x;
    } else { k = nd.link.w; }
  }
  acc[i] = vec4f(s, capped); }`,
};
// Quadrupoles (gqo), level by level: WGSL has no device-wide fences, so Metal's one-pass climb with an atomic counter
// is not safe here. Each pass finishes every node whose two children were finished in an earlier pass (bodies count
// as finished); `rin`/`rout` are the done flags of the previous and this pass, swapped between passes. 64 passes
// exceed the tree's depth; the check reads the root's flag. Q about the node's centre of mass, traceless, stored as
// (Qxx, Qyy, Qzz, Qxy), (Qxz, Qyz, 0, 0).
SRC.quad = `${U}
struct Node { com_m: vec4f, box: vec4f, link: vec4i };
@group(0) @binding(0) var<storage, read> nodes: array<Node>;
@group(0) @binding(1) var<storage, read> pms: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> quad: array<vec4f>;
@group(0) @binding(3) var<storage, read> rin: array<u32>;
@group(0) @binding(4) var<storage, read_write> rout: array<u32>;
@group(0) @binding(5) var<uniform> u: U;
var<private> d1: vec3f; var<private> d2: vec3f;
fn addChild(m: f32, d: vec3f, q0: vec4f, q1: vec4f) {
  let r2 = dot(d, d);
  d1 += q0.xyz + m * (3.0 * d * d - vec3f(r2));
  d2 += vec3f(q0.w, q1.x, q1.y) + m * 3.0 * vec3f(d.x * d.y, d.x * d.z, d.y * d.z);
}
@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = i32(g.x); let n = i32(u.n);
  if (i >= n - 1) { return; }
  if (u.a == 0u) { rout[i] = 0u; return; }            // pass 0 clears
  if (rin[i] != 0u) { rout[i] = 1u; return; }
  let nd = nodes[i];
  let left = nd.link.w; let last = nd.link.z;
  let gg = select(left, -(left + 2), left < 0);
  let right = select(gg + 1, -(gg + 3), last == gg + 1);
  if ((left >= 0 && rin[left] == 0u) || (right >= 0 && rin[right] == 0u)) { rout[i] = 0u; return; }
  d1 = vec3f(0.0); d2 = vec3f(0.0);
  let c = nd.com_m.xyz;
  for (var t = 0; t < 2; t++) {
    let k = select(left, right, t == 1);
    if (k < 0) { let b = pms[-(k + 2)]; addChild(b.w, b.xyz - c, vec4f(0.0), vec4f(0.0)); }
    else { let cm = nodes[k].com_m; addChild(cm.w, cm.xyz - c, quad[2 * k], quad[2 * k + 1]); }
  }
  quad[2 * i] = vec4f(d1, d2.x); quad[2 * i + 1] = vec4f(d2.y, d2.z, 0.0, 0.0);
  rout[i] = 1u;
}`;
// The quadrupole pass count from the tree's depth, with nothing read back. `parents` records each node's and body's
// parent; `depth` climbs from every body to the root and keeps the longest climb (atomicMax), the number of internal
// nodes on the deepest path; `qargs` writes the indirect arguments of the NP level passes, zero workgroups past
// depth + 2 (rounded up to even, so the final flag copy reads the right buffer). (A bound from the nodes' prefix
// lengths was too loose: one pair of equal codes pushes it to 64.)
SRC.dclear = `@group(0) @binding(0) var<storage, read_write> dep: array<u32>;
@compute @workgroup_size(1) fn main() { dep[0] = 0u; }`;
SRC.parents = `${U}
struct Node { com_m: vec4f, box: vec4f, link: vec4i };
@group(0) @binding(0) var<storage, read> nodes: array<Node>;
@group(0) @binding(1) var<storage, read_write> parent: array<i32>;   // node k at k, body j at n + j
@group(0) @binding(2) var<uniform> u: U;
@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = i32(g.x); let n = i32(u.n); if (i >= n - 1) { return; }
  if (i == 0) { parent[0] = -1; }
  let nd = nodes[i];
  let left = nd.link.w; let last = nd.link.z;
  let gm = select(left, -(left + 2), left < 0);
  parent[select(left, n + gm, left < 0)] = i;
  parent[select(gm + 1, n + gm + 1, last == gm + 1)] = i;
}`;
SRC.depth = `${U}
@group(0) @binding(0) var<storage, read> parent: array<i32>;
@group(0) @binding(1) var<storage, read_write> dep: array<atomic<u32>>;
@group(0) @binding(2) var<uniform> u: U;
@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) g: vec3u) {
  let j = i32(g.x); let n = i32(u.n); if (j >= n || n < 2) { return; }
  var k = parent[n + j]; var steps = 0u;
  for (var t = 0; t < 128 && k >= 0; t++) { steps++; k = parent[k]; }
  atomicMax(&dep[0], steps);
}`;
SRC.qargs = `${U}
@group(0) @binding(0) var<storage, read> dep: array<u32>;
@group(0) @binding(1) var<storage, read_write> args: array<u32>;
@group(0) @binding(2) var<uniform> u: U;   // n, NP
@compute @workgroup_size(1) fn main() {
  var passes = min(u.a, dep[0] + 2u);
  passes = max(2u, passes + (passes & 1u));
  let wg = (u.n + 255u) / 256u;
  for (var p = 0u; p < u.a; p++) { args[3u * p] = select(0u, wg, p < passes); args[3u * p + 1u] = 1u; args[3u * p + 2u] = 1u; }
  args[3u * u.a] = passes;   // for the check: the passes used
  args[3u * u.a + 1u] = dep[0];   // and the depth
}`;
// the walk with each accepted cell's quadrupole: a = M d / r^3 - Q d / r^5 + (5/2) (d.Q.d) d / r^7, d = com - p
SRC.walkq = SRC.walk
  .replace('@group(0) @binding(4) var<storage, read> rope: array<i32>;', '@group(0) @binding(4) var<storage, read> rope: array<i32>;\n@group(0) @binding(5) var<storage, read> quad: array<vec4f>;')
  .replace('let inv = inverseSqrt(r2); s += d * (nd.com_m.w * inv * inv * inv); k = nd.link.x;',
    `let inv = inverseSqrt(r2); let inv2 = inv * inv; let inv3 = inv2 * inv; let inv5 = inv3 * inv2;
      let q0 = quad[2 * k]; let q1 = quad[2 * k + 1];
      let qd = vec3f(q0.x * d.x + q0.w * d.y + q1.x * d.z, q0.w * d.x + q0.y * d.y + q1.y * d.z, q1.x * d.x + q1.y * d.y + q0.z * d.z);
      s += d * (nd.com_m.w * inv3) - qd * inv5 + d * (2.5 * dot(d, qd) * inv5 * inv2); k = nd.link.x;`);
if (SRC.walkq === SRC.walk) throw new Error('walkq: replace failed');

const scanSrc = (T, zero, add) => `${U}
${I64}
@group(0) @binding(0) var<storage, read_write> a: array<${T}>;
@group(0) @binding(1) var<storage, read_write> sums: array<${T}>;
@group(0) @binding(2) var<uniform> u: U;
var<workgroup> buf: array<${T}, 256>;
@compute @workgroup_size(256) fn block(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) lid: u32) {
  let base = w.x * 1024u + lid * 4u;
  var v: array<${T}, 4>; var s = ${zero};
  for (var k = 0u; k < 4u; k++) { v[k] = ${zero}; if (base + k < u.n) { v[k] = a[base + k]; } s = ${add('s', 'v[k]')}; }
  buf[lid] = s;
  workgroupBarrier();
  for (var off = 1u; off < 256u; off <<= 1u) {
    var x = ${zero}; if (lid >= off) { x = buf[lid - off]; }
    workgroupBarrier(); buf[lid] = ${add('buf[lid]', 'x')}; workgroupBarrier();
  }
  var run = ${T === 'u32' ? 'buf[lid] - s' : 'sub64(buf[lid], s)'};
  for (var k = 0u; k < 4u; k++) { if (base + k < u.n) { a[base + k] = run; } run = ${add('run', 'v[k]')}; }
  if (lid == 255u) { sums[w.x] = buf[255]; } }
@compute @workgroup_size(256) fn add(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i < u.n) { a[i] = ${add('a[i]', 'sums[i / 1024u]')}; } }`;
SRC.scanU = scanSrc('u32', '0u', (x, y) => `(${x} + ${y})`);
SRC.scanL = scanSrc('vec2u', 'vec2u(0u)', (x, y) => `add64(${x}, ${y})`);

// The scatter with subgroup ballots (as Metal's): used when the device has `subgroups` and a subgroup size of exactly
// 32 (pass { subgroups: true }). WGSL has no subgroup index builtin, so this assumes each subgroup is 32 consecutive
// local invocations, as on Apple GPUs; the tree check's "keys sorted, a permutation" would catch a different layout.
// A key's rank among equal digits in its subgroup comes from eight ballots; subgroups then take offsets in order,
// so the scatter stays stable.
const SCATTER_SG = `enable subgroups;
${U}
@group(0) @binding(0) var<storage, read> kin: array<u32>;
@group(0) @binding(1) var<storage, read> vin: array<u32>;
@group(0) @binding(2) var<storage, read_write> kout: array<u32>;
@group(0) @binding(3) var<storage, read_write> vout: array<u32>;
@group(0) @binding(4) var<storage, read> hist: array<u32>;
@group(0) @binding(5) var<uniform> u: U;
var<workgroup> sgc: array<u32, 2048>;   // 8 subgroups x 256 digits
var<workgroup> base: array<u32, 256>;
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) lid: u32,
                                      @builtin(subgroup_invocation_id) lane: u32) {
  base[lid] = hist[lid * u.b + w.x];
  for (var s = 0u; s < 8u; s++) { sgc[s * 256u + lid] = 0u; }
  workgroupBarrier();
  let k = w.x * 256u + lid;
  let ok = k < u.n;
  let key = select(0u, kin[min(k, u.n - 1u)], ok);
  let d = (key >> u.a) & 255u;
  var m = subgroupBallot(ok).x;
  for (var bit = 0u; bit < 8u; bit++) {
    let on = ((d >> bit) & 1u) != 0u;
    let v = subgroupBallot(on).x;
    m &= select(~v, v, on);
  }
  let rank = countOneBits(m & ((1u << lane) - 1u));
  let sg = (lid - lane) / 32u;
  if (ok && rank == 0u) { sgc[sg * 256u + d] = countOneBits(m); }
  workgroupBarrier();
  var run = 0u;
  for (var s = 0u; s < 8u; s++) { let c = sgc[s * 256u + lid]; sgc[s * 256u + lid] = run; run += c; }
  workgroupBarrier();
  if (ok) { let dst = base[d] + sgc[sg * 256u + d] + rank; kout[dst] = key; vout[dst] = vin[k]; }
}`;

/// Leaf size: a node of last - first < leaf is summed body by body. 1 to 255; 4 by default (round 10's sweep: within
/// 9-16 % of leaf 1 at 1e6 bodies, without leaf 1's loss of accuracy near 1000 bodies). It is compiled into the
/// shaders, so a new value costs new pipelines (makeTreePipelines again), not new buffers.
export const DEFAULT_LEAF = 4;
export function leafFrom(v) {
  const leaf = v === undefined || v === null || v === '' ? DEFAULT_LEAF : Number(v);
  if (!Number.isInteger(leaf) || leaf < 1 || leaf > 255) throw new Error(`leaf must be an integer from 1 to 255, got ${v}`);
  return leaf;
}

export function makeTreePipelines(device, opts = {}) {
  const P = {}, leaf = String(leafFrom(opts.leaf));
  P.leaf = Number(leaf);
  if (opts.subgroups) {
    const module = device.createShaderModule({ code: SCATTER_SG });
    P.scatterSG = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'main' } });
  }
  for (const [name, code] of Object.entries(SRC)) {
    const module = device.createShaderModule({ code: code.replaceAll('LEAFN', leaf) });
    if (name.startsWith('scan')) {
      P[name] = { block: device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'block' } }),
                  add: device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'add' } }) };
    } else P[name] = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'main' } });
  }
  return P;
}

/// Buffers and the list of dispatches for n bodies whose f32 positions and masses are in `inB` (original order).
/// Returns { stages: {keys, sort, sums, nodes, relink}: [{p, g, wg}], walk(theta): passes, pms, nodes2, rope2, keysA,
/// valsA, destroy }.
export function makeTree(device, P, n, inB, accB, opts = {}) {
  const S = GPUBufferUsage, own = [];
  const mk = (size, extra = 0) => { const b = device.createBuffer({ size: Math.max(16, size), usage: S.STORAGE | extra }); own.push(b); return b; };
  const uni = (words) => { const b = device.createBuffer({ size: 16, usage: S.UNIFORM | S.COPY_DST }); device.queue.writeBuffer(b, 0, new Uint32Array(words)); own.push(b); return b; };
  const bg = (p, bufs) => device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: bufs.map((buffer, binding) => ({ binding, resource: { buffer } })) });
  const blocks = Math.ceil(n / 256), un = uni([n, 0, 0, 0]);
  const bb = mk(32), keysA = mk(4 * n, S.COPY_SRC), valsA = mk(4 * n, S.COPY_SRC), keysB = mk(4 * n), valsB = mk(4 * n);
  const hist = mk(4 * 256 * blocks), pms = mk(16 * n), q = mk(8 * 4 * (n + 1));
  const nodes = mk(48 * Math.max(n - 1, 1)), rope = mk(4 * n), nodes2 = mk(48 * Math.max(n - 1, 1), S.COPY_SRC), rope2 = mk(4 * n, S.COPY_SRC);
  const scan = (pp, buf, len, elem) => {
    const out = [];
    const rec = (b, l) => {
      const nb = Math.ceil(l / 1024), sums = mk(Math.max(nb, 1) * elem), ub = uni([l, 0, 0, 0]);
      out.push({ p: pp.block, g: bg(pp.block, [b, sums, ub]), wg: [nb] });
      if (nb > 1) { rec(sums, nb); out.push({ p: pp.add, g: bg(pp.add, [b, sums, ub]), wg: [Math.ceil(l / 256)] }); }
    };
    rec(buf, len);
    return out;
  };
  const g256 = (k) => [Math.ceil(k / 256)];
  const stages = {
    keys: [
      { p: P.binit, g: bg(P.binit, [bb]), wg: [1] },
      { p: P.bounds, g: bg(P.bounds, [inB, bb, un]), wg: g256(n) },
      { p: P.morton, g: bg(P.morton, [inB, bb, keysA, valsA, un]), wg: g256(n) },
    ],
    sort: [],
    sums: [{ p: P.gather, g: bg(P.gather, [inB, valsA, bb, pms, q, un]), wg: g256(n + 1) }, ...scan(P.scanL, q, 4 * (n + 1), 8)],
    nodes: [{ p: P.nodes, g: bg(P.nodes, [keysA, q, bb, nodes, rope, un]), wg: g256(n) }],
    relink: [{ p: P.relink, g: bg(P.relink, [nodes, rope, nodes2, rope2, un]), wg: g256(n) }],
    quad: [],
  };
  let [ki, vi, ko, vo] = [keysA, valsA, keysB, valsB];
  for (let pass = 0; pass < 4; pass++) {
    const ua = uni([n, 8 * pass, blocks, 0]);
    stages.sort.push({ p: P.hist, g: bg(P.hist, [ki, hist, ua]), wg: [blocks] });
    stages.sort.push(...scan(P.scanU, hist, 256 * blocks, 4));
    const sc = P.scatterSG || P.scatter;
    stages.sort.push({ p: sc, g: bg(sc, [ki, vi, ko, vo, hist, ua]), wg: [blocks] });
    [ki, vi, ko, vo] = [ko, vo, ki, vi];
  }
  let quadB = null, readyA = null, qArgs = null;
  if (opts.quad) {   // 64 level passes (pass 0 clears the flags); ends with the flags of pass 63 in readyA
    quadB = mk(32 * Math.max(n - 1, 1), S.COPY_SRC); readyA = mk(4 * Math.max(n - 1, 1), S.COPY_SRC); const readyB = mk(4 * Math.max(n - 1, 1));
    const NP = opts.quadPasses || 64;   // even; at most NP passes, fewer by the depth bound (indirect)
    const dep = mk(16), parent = mk(4 * 2 * n); qArgs = mk(12 * NP + 16, S.INDIRECT | S.COPY_SRC);
    stages.quad.push({ p: P.dclear, g: bg(P.dclear, [dep]), wg: [1] });
    stages.quad.push({ p: P.parents, g: bg(P.parents, [nodes, parent, un]), wg: g256(n) });
    stages.quad.push({ p: P.depth, g: bg(P.depth, [parent, dep, un]), wg: g256(n) });
    stages.quad.push({ p: P.qargs, g: bg(P.qargs, [dep, qArgs, uni([n, NP, 0, 0])]), wg: [1] });
    for (let pass = 0; pass < NP; pass++) {
      const [rin, rout] = pass % 2 === 0 ? [readyB, readyA] : [readyA, readyB];
      stages.quad.push({ p: P.quad, g: bg(P.quad, [nodes, pms, quadB, rin, rout, uni([n, pass, 0, 0])]), wg: g256(n), ind: opts.fixedPasses ? null : qArgs, off: 12 * pass });
    }
    // 64 passes: pass 63 writes readyB; one more copy pass writes readyA so the check reads the final flags there
    stages.quad.push({ p: P.quad, g: bg(P.quad, [nodes, pms, quadB, readyB, readyA, uni([n, NP, 0, 0])]), wg: g256(n) });
  }
  const walk = (theta, eps = 0) => {
    const passes = [];
    for (let first = 0; first < n; first += 262144) {
      const ub = device.createBuffer({ size: 16, usage: S.UNIFORM | S.COPY_DST }); own.push(ub);
      const w = new ArrayBuffer(16); new Uint32Array(w, 0, 2).set([n, first]); new Float32Array(w, 8, 2).set([theta * theta, eps * eps]);
      device.queue.writeBuffer(ub, 0, w);
      passes.push(quadB
        ? { p: P.walkq, g: bg(P.walkq, [pms, accB, nodes2, ub, rope2, quadB]), wg: [Math.ceil(Math.min(262144, n - first) / 128)] }
        : { p: P.walk, g: bg(P.walk, [pms, accB, nodes2, ub, rope2]), wg: [Math.ceil(Math.min(262144, n - first) / 128)] });
    }
    return passes;
  };
  return { stages, walk, keysA, valsA, nodes2, rope2, quadB, readyA, qArgs, quadPassesMax: opts.quadPasses || 64, destroy: () => own.forEach((b) => b.destroy()) };
}

/// The structure check of gpu/nbody_gpu.swift on read-back arrays: keys sorted, order a permutation, a walk that opens
/// every node visits every body once in order, root mass the total. Returns 'ok' or what failed.
export function checkTree(keys, vals, nodesBuf, rope, m, leaf = DEFAULT_LEAF) {
  const n = m.length, seen = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (i > 0 && keys[i] < keys[i - 1]) return `keys not sorted at ${i}`;
    const j = vals[i]; if (j >= n || seen[j]) return `order not a permutation at ${i}`; seen[j] = 1;
  }
  const F = new Float32Array(nodesBuf), I = new Int32Array(nodesBuf);
  let at = 0, k = 0, steps = 0;
  while (k !== -1) {
    if (++steps > 4 * n + 8) return 'walk does not end';
    if (k < -1) { const j = -(k + 2); if (j !== at) return `body ${j} visited where ${at} expected`; at++; k = rope[j]; continue; }
    const first = I[12 * k + 9], last = I[12 * k + 10];
    if (last - first < leaf) { if (first !== at) return `leaf starts at ${first} where ${at} expected`; at = last + 1; k = I[12 * k + 8]; }
    else k = I[12 * k + 11];
  }
  if (at !== n) return `walk saw ${at} of ${n} bodies`;
  let total = 0; for (let i = 0; i < n; i++) total += m[i];
  if (n > 1 && Math.abs(F[3] - total) > 1e-5 * total) return `root mass ${F[3]} against ${total}`;
  return 'ok';
}
