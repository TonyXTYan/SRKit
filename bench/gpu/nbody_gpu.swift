// Round 7: a GPU Newtonian force pass, prototyped in Metal (f32), checked against the f64 direct sum.
//
//   swiftc -O -o gpu/nbody_gpu gpu/nbody_gpu.swift -framework Metal
//   gpu/nbody_gpu <method,...> <sizes> [budget s] [dist] [offset radii]
//
// Methods:
//   tiled      round 6's kernel: one thread a target, sources through threadgroup memory in tiles of 256
//   split      the sources of each target split over S slices (a 2D grid: targets x slices), partial sums
//              written per slice, then a second pass adds the slices in a fixed order; fills the GPU at small N.
//              S is swept (1, 2, 4, ... while slices keep >= 64 sources) and the fastest is reported.
//   bh         Barnes-Hut: an octree built on the CPU (Morton order, leaves of <= 16 bodies, monopoles), walked on
//              the GPU without a stack (each node knows the node after its subtree). A node is used whole when
//              its side l < theta * d (d the distance to its centre of mass) and the target is outside its box.
//              theta = 0.5 and 0.7.
//   raw        tiled, without re-centring (to show what re-centring buys); all others convert to f32 relative to
//              the f64 mean position.
// dist: cube (uniform, as round 6) or plummer (a Plummer sphere: centrally concentrated, like a star cluster).
// offset: the cluster's centre placed this many radii from the origin (the f32 coordinate problem).
//
// Every size is preceded by tools/sysmon.sh (stop on exit 3: memory pressure or temperature) and skipped when the
// pass estimated from the size before is over the budget. Times: GPU time from the command buffers (median of
// passes); BH also reports the CPU tree build. Accuracy: |a - a_ref| / |a_ref| over up to 2,000 sampled bodies,
// a_ref the direct sum in f64 on the CPU. Appends JSON lines to results/round7/metal.jsonl.
import Foundation
import Metal

let source = """
#include <metal_stdlib>
using namespace metal;
constant uint TILE = 256;

// one thread a target; sources in tiles through threadgroup memory (round 6)
kernel void tiled(device const float4 *pm [[buffer(0)]], device float4 *acc [[buffer(1)]],
                  constant uint &n [[buffer(2)]], constant uint &first [[buffer(3)]],
                  uint gid [[thread_position_in_grid]], uint lid [[thread_position_in_threadgroup]]) {
    threadgroup float4 tile[TILE];
    uint i = first + gid;
    float3 xi = i < n ? pm[i].xyz : float3(0.0f);
    float3 s = float3(0.0f);
    for (uint base = 0; base < n; base += TILE) {
        uint j = base + lid;
        tile[lid] = j < n ? pm[j] : float4(0.0f);
        threadgroup_barrier(mem_flags::mem_threadgroup);
        uint lim = min(TILE, n - base);
        for (uint k = 0; k < lim; k++) {
            float4 q = tile[k];
            float3 d = q.xyz - xi;
            float r2 = dot(d, d);
            float inv = rsqrt(r2);
            s += d * (r2 > 0.0f ? q.w * inv * inv * inv : 0.0f);
        }
        threadgroup_barrier(mem_flags::mem_threadgroup);
    }
    if (i < n) acc[i] = float4(s, 0.0f);
}

// targets x slices: threadgroup (bx, y) handles targets bx*256.. and sources of slice y; partial[y*n + i]
struct SplitArgs { uint n; uint slices; uint len; };
kernel void split(device const float4 *pm [[buffer(0)]], device float4 *partial [[buffer(1)]],
                  constant SplitArgs &a [[buffer(2)]],
                  uint2 tg [[threadgroup_position_in_grid]], uint lid [[thread_index_in_threadgroup]]) {
    threadgroup float4 tile[TILE];
    uint i = tg.x * TILE + lid;
    uint lo = tg.y * a.len, hi = min(lo + a.len, a.n);
    float3 xi = i < a.n ? pm[i].xyz : float3(0.0f);
    float3 s = float3(0.0f);
    for (uint base = lo; base < hi; base += TILE) {
        uint j = base + lid;
        tile[lid] = j < hi ? pm[j] : float4(0.0f);
        threadgroup_barrier(mem_flags::mem_threadgroup);
        uint lim = min(TILE, hi - base);
        for (uint k = 0; k < lim; k++) {
            float4 q = tile[k];
            float3 d = q.xyz - xi;
            float r2 = dot(d, d);
            float inv = rsqrt(r2);
            s += d * (r2 > 0.0f ? q.w * inv * inv * inv : 0.0f);
        }
        threadgroup_barrier(mem_flags::mem_threadgroup);
    }
    if (i < a.n) partial[tg.y * a.n + i] = float4(s, 0.0f);
}
kernel void reduce(device const float4 *partial [[buffer(0)]], device float4 *acc [[buffer(1)]],
                   constant SplitArgs &a [[buffer(2)]], uint i [[thread_position_in_grid]]) {
    if (i >= a.n) return;
    float3 s = float3(0.0f);
    for (uint y = 0; y < a.slices; y++) s += partial[y * a.n + i].xyz;   // fixed order
    acc[i] = float4(s, 0.0f);
}

// Barnes-Hut walk. Node: com_m = (centre of mass, mass); box = (box centre, half side);
// link = (next node after this subtree, first body if a leaf else -1, body count, unused).
struct Node { float4 com_m; float4 box; int4 link; };
struct BhArgs { uint n; uint first; float theta2; uint pad; float eps2; uint p1; uint p2; uint p3; };   // eps2: Plummer softening of body-body pairs (round 10)
kernel void bh(device const float4 *pm [[buffer(0)]], device float4 *acc [[buffer(1)]],
               device const Node *nodes [[buffer(2)]], constant BhArgs &a [[buffer(3)]],
               uint gid [[thread_position_in_grid]]) {
    uint i = a.first + gid;
    if (i >= a.n) return;
    float3 p = pm[i].xyz;
    float3 s = float3(0.0f);
    int k = 0;
    // Step cap: a correct walk visits each node at most once (< 2n steps); a bad tree would otherwise hang the GPU.
    // Past 4n + 8 steps the walk stops and acc.w = 1 flags it.
    uint steps = 0, cap = 4 * a.n + 8; float capped = 0.0f;
    while (k >= 0) {
        if (++steps > cap) { capped = 1.0f; break; }
        Node nd = nodes[k];
        if (nd.link.y >= 0) {                       // leaf: every body in it
            for (int b = nd.link.y; b < min(nd.link.y + nd.link.z, int(a.n)); b++) {
                float4 q = pm[b];
                float3 d = q.xyz - p;
                float r2 = dot(d, d);
                float inv = rsqrt(r2 + a.eps2);
                s += d * (r2 > 0.0f ? q.w * inv * inv * inv : 0.0f);
            }
            k = nd.link.x;
            continue;
        }
        float3 d = nd.com_m.xyz - p;
        float r2 = dot(d, d);
        float side = 2.0f * nd.box.w;
        float3 o = abs(p - nd.box.xyz);
        bool inside = max(o.x, max(o.y, o.z)) <= nd.box.w;
        if (!inside && side * side < a.theta2 * r2) {   // far enough: the node as one mass
            float inv = rsqrt(r2);
            s += d * (nd.com_m.w * inv * inv * inv);
            k = nd.link.x;
        } else {
            k = k + 1;                                  // open it: its first child follows it
        }
    }
    acc[i] = float4(s, capped);
}

// ------------------------------------------------ round 8: the tree built on the GPU (a Karras binary radix tree)
inline int ordf(float f) { int b = as_type<int>(f); return b >= 0 ? b : b ^ 0x7fffffff; }
inline float unordf(int b) { return as_type<float>(b >= 0 ? b : b ^ 0x7fffffff); }
// the root cube: centre c, half side h, from the bounds the `bounds` kernel left in bb
inline void rootBox(device const int *bb, thread float3 &c, thread float &h) {
    float3 lo = float3(unordf(bb[0]), unordf(bb[1]), unordf(bb[2]));
    float3 hi = float3(unordf(bb[3]), unordf(bb[4]), unordf(bb[5]));
    c = 0.5f * (lo + hi);
    float3 e = hi - lo;
    h = 0.5f * max(e.x, max(e.y, e.z)) * 1.0001f + 1e-30f;
}
inline uint spread3(uint v) {          // 10 bits -> every third bit
    v &= 1023u;
    v = (v | (v << 16)) & 0x030000FFu;
    v = (v | (v << 8)) & 0x0300F00Fu;
    v = (v | (v << 4)) & 0x030C30C3u;
    v = (v | (v << 2)) & 0x09249249u;
    return v;
}
inline uint compact3(uint v) {         // the inverse
    v &= 0x09249249u;
    v = (v ^ (v >> 2)) & 0x030C30C3u;
    v = (v ^ (v >> 4)) & 0x0300F00Fu;
    v = (v ^ (v >> 8)) & 0xFF0000FFu;
    v = (v ^ (v >> 16)) & 0x000003FFu;
    return v;
}
kernel void bounds_init(device int *bb [[buffer(0)]], uint i [[thread_position_in_grid]]) {
    if (i < 3) bb[i] = 0x7fffffff; else if (i < 6) bb[i] = int(0x80000000u);
}
kernel void bounds(device const float4 *pm [[buffer(0)]], device atomic_int *bb [[buffer(1)]], constant uint &n [[buffer(2)]],
                   uint i [[thread_position_in_grid]], uint lane [[thread_index_in_simdgroup]]) {
    float3 p = pm[min(i, n - 1)].xyz;
    float lx = simd_min(p.x), ly = simd_min(p.y), lz = simd_min(p.z);
    float hx = simd_max(p.x), hy = simd_max(p.y), hz = simd_max(p.z);
    if (lane == 0) {
        atomic_fetch_min_explicit(&bb[0], ordf(lx), memory_order_relaxed);
        atomic_fetch_min_explicit(&bb[1], ordf(ly), memory_order_relaxed);
        atomic_fetch_min_explicit(&bb[2], ordf(lz), memory_order_relaxed);
        atomic_fetch_max_explicit(&bb[3], ordf(hx), memory_order_relaxed);
        atomic_fetch_max_explicit(&bb[4], ordf(hy), memory_order_relaxed);
        atomic_fetch_max_explicit(&bb[5], ordf(hz), memory_order_relaxed);
    }
}
kernel void morton(device const float4 *pm [[buffer(0)]], device const int *bb [[buffer(1)]],
                   device uint *keys [[buffer(2)]], device uint *vals [[buffer(3)]], constant uint &n [[buffer(4)]],
                   uint i [[thread_position_in_grid]]) {
    if (i >= n) return;
    float3 c; float h; rootBox(bb, c, h);
    float3 q = clamp(floor((pm[i].xyz - (c - h)) * (1024.0f / (2.0f * h))), 0.0f, 1023.0f);
    keys[i] = spread3(uint(q.x)) << 2 | spread3(uint(q.y)) << 1 | spread3(uint(q.z));
    vals[i] = i;
}

// LSD radix sort, 8 bits a pass, blocks of 1,024 keys (four tiles of 256): a digit histogram per block, an
// exclusive scan of the histograms (digit-major), then a stable scatter (ranks within a SIMD group from ballots).
struct SortArgs { uint n; uint shift; uint blocks; uint pad; };
kernel void rs_hist(device const uint *keys [[buffer(0)]], device uint *hist [[buffer(1)]], constant SortArgs &a [[buffer(2)]],
                    uint b [[threadgroup_position_in_grid]], uint lid [[thread_index_in_threadgroup]]) {
    threadgroup atomic_uint cnt[256];
    atomic_store_explicit(&cnt[lid], 0u, memory_order_relaxed);
    threadgroup_barrier(mem_flags::mem_threadgroup);
    for (uint t = 0; t < 4; t++) {
        uint k = b * 1024 + t * 256 + lid;
        if (k < a.n) atomic_fetch_add_explicit(&cnt[(keys[k] >> a.shift) & 255u], 1u, memory_order_relaxed);
    }
    threadgroup_barrier(mem_flags::mem_threadgroup);
    hist[lid * a.blocks + b] = atomic_load_explicit(&cnt[lid], memory_order_relaxed);
}
kernel void rs_scatter(device const uint *kin [[buffer(0)]], device const uint *vin [[buffer(1)]],
                       device uint *kout [[buffer(2)]], device uint *vout [[buffer(3)]],
                       device const uint *hist [[buffer(4)]], constant SortArgs &a [[buffer(5)]],
                       uint b [[threadgroup_position_in_grid]], uint lid [[thread_index_in_threadgroup]],
                       uint lane [[thread_index_in_simdgroup]], uint sg [[simdgroup_index_in_threadgroup]]) {
    threadgroup uint base[256];
    threadgroup uint sgc[8][256];
    threadgroup uint tot[256];
    base[lid] = hist[lid * a.blocks + b];
    for (uint s = 0; s < 8; s++) sgc[s][lid] = 0;
    threadgroup_barrier(mem_flags::mem_threadgroup);
    ulong lt = (1ul << lane) - 1ul;
    for (uint t = 0; t < 4; t++) {
        uint k = b * 1024 + t * 256 + lid;
        bool ok = k < a.n;
        uint key = ok ? kin[k] : 0u;
        uint d = (key >> a.shift) & 255u;
        ulong m = ulong(static_cast<simd_vote::vote_t>(simd_ballot(ok)));
        for (uint bit = 0; bit < 8; bit++) {
            bool on = ((d >> bit) & 1u) != 0u;
            ulong v = ulong(static_cast<simd_vote::vote_t>(simd_ballot(on)));
            m &= on ? v : ~v;
        }
        uint rank = popcount(m & lt), count = popcount(m);
        if (ok && rank == 0) sgc[sg][d] = count;
        threadgroup_barrier(mem_flags::mem_threadgroup);
        uint run = 0;
        for (uint s = 0; s < 8; s++) { uint c = sgc[s][lid]; sgc[s][lid] = run; run += c; }
        tot[lid] = run;
        threadgroup_barrier(mem_flags::mem_threadgroup);
        if (ok) { uint dst = base[d] + sgc[sg][d] + rank; kout[dst] = key; vout[dst] = vin[k]; }
        threadgroup_barrier(mem_flags::mem_threadgroup);
        base[lid] += tot[lid];
        for (uint s = 0; s < 8; s++) sgc[s][lid] = 0;
        threadgroup_barrier(mem_flags::mem_threadgroup);
    }
}

// bodies into Morton order; mass and mass x position as exact fixed-point integers (mass in 2^-16, position in
// 2^-20 of the root half side) in q = [m | m x | m y | m z], each n + 1 long (the last 0), to be prefix-summed
kernel void gather(device const float4 *pm [[buffer(0)]], device const uint *vals [[buffer(1)]], device const int *bb [[buffer(2)]],
                   device float4 *pms [[buffer(3)]], device long *q [[buffer(4)]], constant uint &n [[buffer(5)]],
                   uint k [[thread_position_in_grid]]) {
    if (k > n) return;
    uint n1 = n + 1;
    if (k == n) { q[k] = 0; q[n1 + k] = 0; q[2 * n1 + k] = 0; q[3 * n1 + k] = 0; return; }
    float4 p = pm[vals[k]];
    pms[k] = p;
    float3 c; float h; rootBox(bb, c, h);
    float3 u = (p.xyz - c) / h;
    long qm = long(rint(p.w * 65536.0f));
    q[k] = qm;
    q[n1 + k] = qm * long(rint(u.x * 1048576.0f));
    q[2 * n1 + k] = qm * long(rint(u.y * 1048576.0f));
    q[3 * n1 + k] = qm * long(rint(u.z * 1048576.0f));
}

// Karras (2012): internal node i (0 .. n-2) covers a range of sorted bodies with i at one end; its children are
// node g / g+1 or the single bodies g / g+1 (coded -(j+2)). Its box is the Morton cell of the range's common prefix;
// its mass and centre of mass come from differences of the prefix sums. The walk's "next after this subtree" (rope)
// depends only on the last body b of a subtree: the right child of the node that splits at b.
inline int delta(device const uint *code, int n, int i, int j) {
    if (j < 0 || j >= n) return -1;
    uint a = code[i], b = code[j];
    return a == b ? 32 + int(clz(uint(i) ^ uint(j))) : int(clz(a ^ b));
}
inline int dirOf(device const uint *code, int n, int i) { return delta(code, n, i, i + 1) > delta(code, n, i, i - 1) ? 1 : -1; }
inline int ropeOf(device const uint *code, int n, int b) {
    if (b >= n - 1) return -1;
    int c = b + 1;
    return (c <= n - 2 && dirOf(code, n, c) > 0) ? c : -(c + 2);
}
kernel void nodes_build(device const uint *code [[buffer(0)]], device const long *q [[buffer(1)]], device const int *bb [[buffer(2)]],
                        device Node *nodes [[buffer(3)]], device int *rope [[buffer(4)]], constant uint &nu [[buffer(5)]],
                        device int *parent [[buffer(6)]],
                        uint gi [[thread_position_in_grid]]) {
    int n = int(nu), i = int(gi);
    if (i >= n) return;
    rope[i] = ropeOf(code, n, i);
    if (i >= n - 1) return;
    if (i == 0) parent[0] = -1;
    int d = dirOf(code, n, i);
    int dmin = delta(code, n, i, i - d);
    int lmax = 2;
    while (delta(code, n, i, i + lmax * d) > dmin) lmax *= 2;
    int l = 0;
    for (int t = lmax / 2; t >= 1; t /= 2) if (delta(code, n, i, i + (l + t) * d) > dmin) l += t;
    int j = i + l * d;
    int dn = delta(code, n, i, j);
    int s = 0, t = l;
    do { t = (t + 1) / 2; if (delta(code, n, i, i + (s + t) * d) > dn) s += t; } while (t > 1);
    int g = i + s * d + min(d, 0);
    int first = min(i, j), last = max(i, j);
    int left = first == g ? -(g + 2) : g;
    // parents for the quadrupole pass: parent[k] of node k, parent[n + j] of body j
    parent[first == g ? n + g : g] = i;
    parent[last == g + 1 ? n + g + 1 : g + 1] = i;
    int lev = min((min(dn, 32) - 2) / 3, 10);
    uint cell = code[first] >> uint(30 - 3 * lev);
    float3 c; float h; rootBox(bb, c, h);
    float side = 2.0f * h / float(1u << uint(lev));
    float3 idx = float3(float(compact3(cell >> 2)), float(compact3(cell >> 1)), float(compact3(cell)));
    float3 bc = (c - h) + (idx + 0.5f) * side;
    uint n1 = nu + 1;
    long M = q[last + 1] - q[first];
    long X = q[n1 + last + 1] - q[n1 + first];
    long Y = q[2 * n1 + last + 1] - q[2 * n1 + first];
    long Z = q[3 * n1 + last + 1] - q[3 * n1 + first];
    float3 com = c + h * float3(float(X), float(Y), float(Z)) / (float(M) * 1048576.0f);
    // a full octree cell: every body of the cell is in this node, i.e. the parent's prefix ends above this level
    // (the parent extends the range across the boundary with the longer common prefix). A partial cell gets a
    // negative half side, so the octree-equivalent walk (gbo) never uses it as one mass.
    int dpar = max(delta(code, n, first - 1, first), delta(code, n, last, last + 1));
    int parentBits = dpar < 0 ? -1 : min(dpar, 32) - 2;
    bool full = parentBits < 3 * lev;
    Node nd;
    nd.com_m = float4(com, float(M) / 65536.0f);
    nd.box = float4(bc, full ? 0.5f * side : -0.5f * side);
    nd.link = int4(ropeOf(code, n, last), first, last, left);
    nodes[i] = nd;
}

// gbo only: bypass the partial cells. A walk that meets a partial cell of LEAF or more bodies always goes to its left
// child, so every link (left child, rope, a body's rope) can point straight to the first node down that left spine
// that is a full cell, a leaf of fewer than LEAF bodies or a single body. Within one octree level the chain is at most two
// nodes (longer only among bodies with equal codes). Racing threads read either the old or the new link; both lead
// to the same end.
inline int skipPartial(device const Node *nodes, int k) {   // at most 128 steps; stopping early only trims less
    for (int t = 0; t < 128 && k >= 0; t++) {
        Node nd = nodes[k];
        if (nd.link.z - nd.link.y < LEAF || nd.box.w >= 0.0f) break;
        k = nd.link.w;
    }
    return k;
}
kernel void relink(device Node *nodes [[buffer(0)]], device int *rope [[buffer(1)]], constant uint &nu [[buffer(2)]],
                   uint gi [[thread_position_in_grid]]) {
    int n = int(nu), i = int(gi);
    if (i >= n) return;
    rope[i] = skipPartial(nodes, rope[i]);
    if (i >= n - 1) return;
    nodes[i].link.x = skipPartial(nodes, nodes[i].link.x);
    nodes[i].link.w = skipPartial(nodes, nodes[i].link.w);
}

// the walk over the binary tree: link = (rope, first body, last body, left child); a node of last - first < LEAF is a leaf (env LEAF, default 4)
kernel void bh2(device const float4 *pm [[buffer(0)]], device float4 *acc [[buffer(1)]],
                device const Node *nodes [[buffer(2)]], constant BhArgs &a [[buffer(3)]], device const int *rope [[buffer(4)]],
                uint gid [[thread_position_in_grid]]) {
    uint i = a.first + gid;
    if (i >= a.n) return;
    float3 p = pm[i].xyz;
    float3 s = float3(0.0f);
    int k = 0;
    uint steps = 0, cap = 4 * a.n + 8; float capped = 0.0f;   // step cap, as bh
    while (k != -1) {
        if (++steps > cap) { capped = 1.0f; break; }
        if (k < -1) {                               // a single body
            int j = -(k + 2);
            float4 q = pm[j];
            float3 d = q.xyz - p;
            float r2 = dot(d, d);
            float inv = rsqrt(r2 + a.eps2);
            s += d * (r2 > 0.0f ? q.w * inv * inv * inv : 0.0f);
            k = rope[j];
            continue;
        }
        Node nd = nodes[k];
        if (nd.link.z - nd.link.y < LEAF) {           // leaf: every body in it
            for (int b = max(nd.link.y, 0); b <= min(nd.link.z, int(a.n) - 1); b++) {
                float4 q = pm[b];
                float3 d = q.xyz - p;
                float r2 = dot(d, d);
                float inv = rsqrt(r2 + a.eps2);
                s += d * (r2 > 0.0f ? q.w * inv * inv * inv : 0.0f);
            }
            k = nd.link.x;
            continue;
        }
        if (a.pad != 0 && nd.box.w < 0.0f) { k = nd.link.w; continue; }   // gbo: only full cells are used whole
        float hw = abs(nd.box.w);
        float3 d = nd.com_m.xyz - p;
        float r2 = dot(d, d);
        float side = 2.0f * hw;
        float3 o = abs(p - nd.box.xyz);
        bool inside = max(o.x, max(o.y, o.z)) <= hw;
        if (!inside && side * side < a.theta2 * r2) {
            float inv = rsqrt(r2);
            s += d * (nd.com_m.w * inv * inv * inv);
            k = nd.link.x;
        } else {
            k = nd.link.w;
        }
    }
    acc[i] = float4(s, capped);
}

// Group walk (ggo): the 32 lanes of a SIMD group hold 32 consecutive bodies in Morton order and walk the relinked
// tree together. A cell is used whole only if it is far enough from the group's bounding box (the theta test at the
// box's nearest point) and does not overlap it; otherwise all lanes open it. Every lane takes the same path, so each
// node is fetched once for the group and no lane waits on another; each lane still sums its own forces.
kernel void bhg(device const float4 *pm [[buffer(0)]], device float4 *acc [[buffer(1)]],
                device const Node *nodes [[buffer(2)]], constant BhArgs &a [[buffer(3)]], device const int *rope [[buffer(4)]],
                uint gid [[thread_position_in_grid]]) {
    uint i = a.first + gid;
    if (i >= a.n) return;                            // lanes past n are inactive; the rest stay uniform
    float3 p = pm[i].xyz;
    // group = 2^a.pad consecutive lanes (1..32): bounding box by xor-shuffle reductions within the group. Lanes past n
    // are inactive; a shuffle from one returns an undefined value, so the last body's group uses only lanes < n.
    float3 lo = p, hi = p;
    for (ushort m = 1; m < ushort(1u << a.pad); m <<= 1) {
        float3 lo2 = simd_shuffle_xor(lo, m), hi2 = simd_shuffle_xor(hi, m);
        bool ok = (i ^ uint(m)) < a.n;
        lo = ok ? min(lo, lo2) : lo; hi = ok ? max(hi, hi2) : hi;
    }
    float3 gc = 0.5f * (lo + hi), gh = 0.5f * (hi - lo);
    // Morton order jumps across the domain at octant boundaries, so a few groups span far more than their share of
    // space and would open most of the tree. Past 4x the side expected for G of n bodies, the lanes walk per body.
    float rootSide = 2.0f * abs(nodes[0].box.w);
    float expected = rootSide * pow(float(1u << a.pad) / float(a.n), 1.0f / 3.0f);
    if (max(gh.x, max(gh.y, gh.z)) * 2.0f > 4.0f * expected) { gc = p; gh = float3(0.0f); }
    float3 s = float3(0.0f);
    int k = 0;
    uint steps = 0, cap = 4 * a.n + 8; float capped = 0.0f;   // step cap, as bh
    while (k != -1) {
        if (++steps > cap) { capped = 1.0f; break; }
        if (k < -1) {
            int j = -(k + 2);
            float4 q = pm[j];
            float3 d = q.xyz - p;
            float r2 = dot(d, d);
            float inv = rsqrt(r2 + a.eps2);
            s += d * (r2 > 0.0f ? q.w * inv * inv * inv : 0.0f);
            k = rope[j];
            continue;
        }
        Node nd = nodes[k];
        if (nd.link.z - nd.link.y < LEAF) {
            for (int b = max(nd.link.y, 0); b <= min(nd.link.z, int(a.n) - 1); b++) {
                float4 q = pm[b];
                float3 d = q.xyz - p;
                float r2 = dot(d, d);
                float inv = rsqrt(r2 + a.eps2);
                s += d * (r2 > 0.0f ? q.w * inv * inv * inv : 0.0f);
            }
            k = nd.link.x;
            continue;
        }
        if (nd.box.w < 0.0f) { k = nd.link.w; continue; }
        float hw = nd.box.w;
        float3 o = max(abs(nd.com_m.xyz - gc) - gh, 0.0f);
        float r2min = dot(o, o);
        bool overlap = all(abs(nd.box.xyz - gc) <= gh + hw);
        float side = 2.0f * hw;
        if (!overlap && side * side < a.theta2 * r2min) {
            float3 d = nd.com_m.xyz - p;
            float r2 = dot(d, d);
            float inv = rsqrt(r2);
            s += d * (nd.com_m.w * inv * inv * inv);
            k = nd.link.x;
        } else {
            k = nd.link.w;
        }
    }
    acc[i] = float4(s, capped);
}

// Quadrupoles (gqo): Q = sum m (3 d d^T - |d|^2 I) about each node's centre of mass, traceless, stored as
// (Qxx, Qyy, Qzz, Qxy), (Qxz, Qyz, 0, 0). Bottom-up over the binary tree: one thread per body climbs; at each node
// the first child to arrive stops and the second combines both children (parallel-axis rule), so every node is done
// once, after both children. The counter is atomic; the fences order each node's Q before its counter.
kernel void quad_clear(device atomic_uint *cnt [[buffer(0)]], constant uint &nu [[buffer(1)]], uint i [[thread_position_in_grid]]) {
    if (i + 1 < nu) atomic_store_explicit(&cnt[i], 0u, memory_order_relaxed);
}
inline void addChild(thread float3 &d1, thread float3 &d2, float m, float3 d, float4 q0, float4 q1) {
    float r2 = dot(d, d);
    d1 += float3(q0.x, q0.y, q0.z) + m * (3.0f * d * d - r2);
    d2 += float3(q0.w, q1.x, q1.y) + m * 3.0f * float3(d.x * d.y, d.x * d.z, d.y * d.z);
}
kernel void quad_up(device const Node *nodes [[buffer(0)]], device const float4 *pms [[buffer(1)]],
                    device const int *parent [[buffer(2)]], device atomic_uint *cnt [[buffer(3)]],
                    device coherent(device) float4 *quad [[buffer(4)]], constant uint &nu [[buffer(5)]],
                    uint gj [[thread_position_in_grid]]) {
    int n = int(nu), j = int(gj);
    if (j >= n || n < 2) return;
    int p = parent[n + j];
    for (int guard = 0; p >= 0 && guard < 128; guard++) {
        if (atomic_fetch_add_explicit(&cnt[p], 1u, memory_order_relaxed) == 0u) return;   // the other child is not done
        atomic_thread_fence(mem_flags::mem_device, memory_order_seq_cst, thread_scope_device);
        Node nd = nodes[p];
        int first = nd.link.y, last = nd.link.z, left = nd.link.w;
        int g = left < 0 ? -(left + 2) : left;
        int kids[2] = { left, last == g + 1 ? -(g + 3) : g + 1 };
        float3 c = nd.com_m.xyz, d1 = float3(0.0f), d2 = float3(0.0f);
        for (int t = 0; t < 2; t++) {
            int k = kids[t];
            if (k < 0) { float4 b = pms[-(k + 2)]; addChild(d1, d2, b.w, b.xyz - c, float4(0.0f), float4(0.0f)); }
            else { float4 cm = nodes[k].com_m; addChild(d1, d2, cm.w, cm.xyz - c, quad[2 * k], quad[2 * k + 1]); }
        }
        quad[2 * p] = float4(d1, d2.x); quad[2 * p + 1] = float4(d2.y, d2.z, 0.0f, 0.0f);
        atomic_thread_fence(mem_flags::mem_device, memory_order_seq_cst, thread_scope_device);
        p = parent[p];
        (void)first;
    }
}
// gbo's walk with each accepted cell's quadrupole: a = M d / r^3 - Q d / r^5 + (5/2) (d.Q.d) d / r^7, d = com - p.
kernel void bh2q(device const float4 *pm [[buffer(0)]], device float4 *acc [[buffer(1)]],
                 device const Node *nodes [[buffer(2)]], constant BhArgs &a [[buffer(3)]], device const int *rope [[buffer(4)]],
                 device const float4 *quad [[buffer(5)]],
                 uint gid [[thread_position_in_grid]]) {
    uint i = a.first + gid;
    if (i >= a.n) return;
    float3 p = pm[i].xyz;
    float3 s = float3(0.0f);
    int k = 0;
    uint steps = 0, cap = 4 * a.n + 8; float capped = 0.0f;
    while (k != -1) {
        if (++steps > cap) { capped = 1.0f; break; }
        if (k < -1 && a.p1 == 1u) { k = rope[-(k + 2)]; continue; }   // gfq: far field only, bodies left to the CPU
        if (k < -1) {
            int j = -(k + 2);
            float4 q = pm[j];
            float3 d = q.xyz - p;
            float r2 = dot(d, d);
            float inv = rsqrt(r2 + a.eps2);
            s += d * (r2 > 0.0f ? q.w * inv * inv * inv : 0.0f);
            k = rope[j];
            continue;
        }
        Node nd = nodes[k];
        // Round 10: the "far enough" test comes first, for small nodes too (leaf-first summed far leaves body by body);
        // a small node that is not used whole is summed body by body; a partial cell is never used whole.
        bool small = nd.link.z - nd.link.y < LEAF;
        bool full = nd.box.w >= 0.0f;
        float hw = abs(nd.box.w);
        float3 d = nd.com_m.xyz - p;
        float r2 = dot(d, d);
        float side = 2.0f * hw;
        float3 o = abs(p - nd.box.xyz);
        bool inside = max(o.x, max(o.y, o.z)) <= hw;
        // a.pad = 1 (gqd): Barnes' offset test, r > side / theta + delta, delta = |centre of mass - box centre|
        bool far;
        if (a.pad == 1) { float delta = length(nd.com_m.xyz - nd.box.xyz), rr = sqrt(r2) - delta; far = rr > 0.0f && side * side < a.theta2 * rr * rr; }
        else far = side * side < a.theta2 * r2;
        if (full && !inside && far) {
            float inv = rsqrt(r2), inv2 = inv * inv, inv3 = inv2 * inv, inv5 = inv3 * inv2;
            float4 q0 = quad[2 * k], q1 = quad[2 * k + 1];
            float3 qd = float3(q0.x * d.x + q0.w * d.y + q1.x * d.z,
                               q0.w * d.x + q0.y * d.y + q1.y * d.z,
                               q1.x * d.x + q1.y * d.y + q0.z * d.z);
            float dqd = dot(d, qd);
            s += d * (nd.com_m.w * inv3) - qd * inv5 + d * (2.5f * dqd * inv5 * inv2);
            k = nd.link.x;
        } else if (small) {
            if (a.p1 != 1u) {   // gfq leaves the near field to the CPU
                for (int b = max(nd.link.y, 0); b <= min(nd.link.z, int(a.n) - 1); b++) {
                    float4 q = pm[b];
                    float3 dd = q.xyz - p;
                    float rr2 = dot(dd, dd);
                    float inv = rsqrt(rr2 + a.eps2);
                    s += dd * (rr2 > 0.0f ? q.w * inv * inv * inv : 0.0f);
                }
            }
            k = nd.link.x;
        } else {
            k = nd.link.w;
        }
    }
    acc[i] = float4(s, capped);
}

// One leapfrog step on the GPU (fbo, fqo): acc is in Morton order (vals maps it to the original index), positions
// and velocities in the original order. Kick then drift: v += a dt, x += v dt (G = 1).
kernel void kick_drift(device float4 *pm [[buffer(0)]], device float4 *vel [[buffer(1)]], device const float4 *acc [[buffer(2)]],
                       device const uint *vals [[buffer(3)]], constant float2 &nd [[buffer(4)]], uint k [[thread_position_in_grid]]) {
    uint n = as_type<uint>(nd.x);
    if (k >= n) return;
    uint j = vals[k];
    float dt = nd.y;
    float3 v = vel[j].xyz + acc[k].xyz * dt;
    vel[j] = float4(v, 0.0f);
    pm[j] = float4(pm[j].xyz + v * dt, pm[j].w);
}

// Packed 32-byte nodes (gpo, gpq): (com, mass) and (rope, left, first, w), where w holds the signed half side as an
// f32 whose lowest 8 mantissa bits carry min(last - first, 255) (a leaf has last - first < LEAF <= 255). The box centre is
// dropped: the walk opens a cell when the body is within 2 half sides of its centre of mass, which contains the cell
// (the centre of mass lies inside it), so it opens every cell the 48-byte walk opens and a few more near ones.
struct PNode { float4 com_m; int4 link; };
kernel void pack_nodes(device const Node *nodes [[buffer(0)]], device PNode *packed [[buffer(1)]], constant uint &nu [[buffer(2)]],
                       uint i [[thread_position_in_grid]]) {
    if (i + 1 >= nu) return;
    Node nd = nodes[i];
    uint d = uint(min(max(nd.link.z - nd.link.y, 0), 255));
    PNode pn;
    pn.com_m = nd.com_m;
    pn.link = int4(nd.link.x, nd.link.w, nd.link.y, int((as_type<uint>(nd.box.w) & ~0xffu) | d));
    packed[i] = pn;
}
// a.pad bit 1: quadrupoles (gpq)
kernel void bh2p(device const float4 *pm [[buffer(0)]], device float4 *acc [[buffer(1)]],
                 device const PNode *nodes [[buffer(2)]], constant BhArgs &a [[buffer(3)]], device const int *rope [[buffer(4)]],
                 device const float4 *quad [[buffer(5)]],
                 uint gid [[thread_position_in_grid]]) {
    uint i = a.first + gid;
    if (i >= a.n) return;
    float3 p = pm[i].xyz;
    float3 s = float3(0.0f);
    int k = 0;
    bool useQ = (a.pad & 2u) != 0u;
    uint steps = 0, cap = 4 * a.n + 8; float capped = 0.0f;
    while (k != -1) {
        if (++steps > cap) { capped = 1.0f; break; }
        if (k < -1) {
            int j = -(k + 2);
            float4 q = pm[j];
            float3 d = q.xyz - p;
            float r2 = dot(d, d);
            float inv = rsqrt(r2 + a.eps2);
            s += d * (r2 > 0.0f ? q.w * inv * inv * inv : 0.0f);
            k = rope[j];
            continue;
        }
        PNode nd = nodes[k];
        uint w = uint(nd.link.w);
        int dl = int(w & 0xffu);
        if (dl < LEAF) {
            int first = max(nd.link.z, 0), last = min(nd.link.z + dl, int(a.n) - 1);
            for (int b = first; b <= last; b++) {
                float4 q = pm[b];
                float3 d = q.xyz - p;
                float r2 = dot(d, d);
                float inv = rsqrt(r2 + a.eps2);
                s += d * (r2 > 0.0f ? q.w * inv * inv * inv : 0.0f);
            }
            k = nd.link.x;
            continue;
        }
        float hws = as_type<float>(w & ~0xffu);
        if (hws < 0.0f) { k = nd.link.y; continue; }
        float3 d = nd.com_m.xyz - p;
        float r2 = dot(d, d);
        float side = 2.0f * hws;
        float3 o = abs(d);
        bool near = max(o.x, max(o.y, o.z)) <= side;
        if (!near && side * side < a.theta2 * r2) {
            float inv = rsqrt(r2), inv2 = inv * inv, inv3 = inv2 * inv;
            s += d * (nd.com_m.w * inv3);
            if (useQ) {
                float inv5 = inv3 * inv2;
                float4 q0 = quad[2 * k], q1 = quad[2 * k + 1];
                float3 qd = float3(q0.x * d.x + q0.w * d.y + q1.x * d.z, q0.w * d.x + q0.y * d.y + q1.y * d.z, q1.x * d.x + q1.y * d.y + q0.z * d.z);
                s += -qd * inv5 + d * (2.5f * dot(d, qd) * inv5 * inv2);
            }
            k = nd.link.x;
        } else {
            k = nd.link.y;
        }
    }
    acc[i] = float4(s, capped);
}
""" + scanSource("uint", "u") + scanSource("long", "l")

/// Exclusive prefix sum in blocks of 1,024 (256 threads, 4 elements each): scan_block leaves each block scanned and
/// its total in sums; the host scans the sums the same way and scan_add adds them back.
func scanSource(_ t: String, _ name: String) -> String { """

kernel void scan_block_\(name)(device \(t) *a [[buffer(0)]], device \(t) *sums [[buffer(1)]], constant uint &n [[buffer(2)]],
                         uint tg [[threadgroup_position_in_grid]], uint lid [[thread_index_in_threadgroup]]) {
    threadgroup \(t) buf[256];
    uint base = tg * 1024 + lid * 4;
    \(t) v[4]; \(t) s = 0;
    for (uint k = 0; k < 4; k++) { v[k] = base + k < n ? a[base + k] : \(t)(0); s += v[k]; }
    buf[lid] = s;
    threadgroup_barrier(mem_flags::mem_threadgroup);
    for (uint off = 1; off < 256; off <<= 1) {
        \(t) x = lid >= off ? buf[lid - off] : \(t)(0);
        threadgroup_barrier(mem_flags::mem_threadgroup);
        buf[lid] += x;
        threadgroup_barrier(mem_flags::mem_threadgroup);
    }
    \(t) run = buf[lid] - s;
    for (uint k = 0; k < 4; k++) { if (base + k < n) a[base + k] = run; run += v[k]; }
    if (lid == 255) sums[tg] = buf[255];
}
kernel void scan_add_\(name)(device \(t) *a [[buffer(0)]], device const \(t) *sums [[buffer(1)]], constant uint &n [[buffer(2)]],
                       uint i [[thread_position_in_grid]]) {
    if (i < n) a[i] += sums[i / 1024];
}
""" }

// ------------------------------------------------------------------------------------------------- helpers
func uniform(_ count: Int, _ seed: UInt64) -> [Double] {
    var s = seed
    return (0..<count).map { _ in
        s ^= s << 13; s ^= s >> 7; s ^= s << 17
        return Double(s >> 11) / Double(UInt64(1) << 53)
    }
}
func median(_ v: [Double]) -> Double { let s = v.sorted(); return s[s.count / 2] }
func now() -> Double { Double(DispatchTime.now().uptimeNanoseconds) / 1e9 }
func fmt(_ x: Double, _ f: String = "%.4g") -> String { String(format: f, x) }
func sysmon() -> (String, Bool) {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/bin/bash")
    p.arguments = ["tools/sysmon.sh"]
    let pipe = Pipe(); p.standardOutput = pipe
    try! p.run(); p.waitUntilExit()
    let s = String(data: pipe.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8)!.trimmingCharacters(in: .whitespacesAndNewlines)
    return (s, p.terminationStatus == 3)
}

/// `n` bodies, masses 1 to 1.5, G = 1. cube: uniform in a cube of half-side n^(1/3) (round 6's cluster);
/// plummer: a Plummer sphere of scale radius n^(1/3) / 4, radii capped at 20 scale radii.
func bodies(_ n: Int, _ dist: String, offsetRadii: Double) -> ([SIMD3<Double>], [Double]) {
    let rad = cbrt(Double(n))
    let u = uniform(6 * n, 0x0123_4567_89AB_CDEF ^ UInt64(n))
    var x = [SIMD3<Double>](); x.reserveCapacity(n)
    var m = [Double](); m.reserveCapacity(n)
    let c = SIMD3<Double>(offsetRadii * rad, 0, 0)
    for i in 0..<n {
        m.append(1 + 0.5 * u[6 * i])
        if dist == "plummer" {
            let a = rad / 4
            let f = max(min(u[6 * i + 1], 0.999), 1e-9)
            let r = min(a / (pow(f, -2.0 / 3.0) - 1).squareRoot(), 20 * a)
            let z = 2 * u[6 * i + 2] - 1, ph = 2 * Double.pi * u[6 * i + 3], q = (1 - z * z).squareRoot()
            x.append(c + SIMD3(q * cos(ph), q * sin(ph), z) * r)
        } else {
            x.append(c + SIMD3(2 * u[6 * i + 1] - 1, 2 * u[6 * i + 2] - 1, 2 * u[6 * i + 3] - 1) * rad)
        }
    }
    return (x, m)
}

// ---------------------------------------------------------------------------------------------- the octree
struct Node { var com_m: SIMD4<Float>; var box: SIMD4<Float>; var link: SIMD4<Int32> }

/// Builds the octree over bodies already re-centred (f64), in Morton order. Returns the order (sorted index ->
/// original index) and the nodes in pre-order, each with the index of the node after its subtree.
func buildTree(_ x: [SIMD3<Double>], _ m: [Double], leaf: Int) -> (order: [Int], nodes: [Node]) {
    let n = x.count
    var lo = SIMD3<Double>(repeating: .infinity), hi = SIMD3<Double>(repeating: -.infinity)
    for p in x { lo = pointwiseMin(lo, p); hi = pointwiseMax(hi, p) }
    let half = ((hi - lo).max() / 2) * (1 + 1e-9) + 1e-300
    let centre = (lo + hi) / 2
    let base = centre - SIMD3(repeating: half)
    let scale = Double(1 << 21) / (2 * half)
    func spread(_ v: UInt64) -> UInt64 {          // 21 bits -> every third bit
        var x = v & 0x1fffff
        x = (x | x << 32) & 0x1f00000000ffff
        x = (x | x << 16) & 0x1f0000ff0000ff
        x = (x | x << 8) & 0x100f00f00f00f00f
        x = (x | x << 4) & 0x10c30c30c30c30c3
        x = (x | x << 2) & 0x1249249249249249
        return x
    }
    var codes = [UInt64](repeating: 0, count: n)
    for i in 0..<n {
        let q = (x[i] - base) * scale
        let c = SIMD3<UInt64>(UInt64(max(0, min(q.x, 2097151))), UInt64(max(0, min(q.y, 2097151))), UInt64(max(0, min(q.z, 2097151))))
        codes[i] = spread(c.x) << 2 | spread(c.y) << 1 | spread(c.z)
    }
    let order = (0..<n).sorted { codes[$0] < codes[$1] }
    let sc = order.map { codes[$0] }
    var nodes = [Node](); nodes.reserveCapacity(2 * n / leaf + 64)
    // recursive build over [a, b) at depth `level` (box of half-side h about c)
    func build(_ a: Int, _ b: Int, _ level: Int, _ c: SIMD3<Double>, _ h: Double) {
        let me = nodes.count
        nodes.append(Node(com_m: .zero, box: SIMD4<Float>(Float(c.x), Float(c.y), Float(c.z), Float(h)), link: SIMD4(-1, -1, 0, 0)))
        var mass = 0.0, mx = SIMD3<Double>.zero
        for k in a..<b { let j = order[k]; mass += m[j]; mx += x[j] * m[j] }
        let com = mx / mass
        if b - a <= leaf || level >= 21 {
            nodes[me].link.y = Int32(a); nodes[me].link.z = Int32(b - a)
        } else {
            let shift = UInt64(3 * (20 - level))
            var s = a
            while s < b {
                let oct = (sc[s] >> shift) & 7
                var e = s
                // children are contiguous in Morton order: binary search the end of this octant
                var l = s, r = b
                while l < r { let mid = (l + r) / 2; if (sc[mid] >> shift) & 7 <= oct { l = mid + 1 } else { r = mid } }
                e = l
                let off = SIMD3<Double>(oct & 4 != 0 ? 1 : -1, oct & 2 != 0 ? 1 : -1, oct & 1 != 0 ? 1 : -1) * (h / 2)
                build(s, e, level + 1, c + off, h / 2)
                s = e
            }
        }
        nodes[me].com_m = SIMD4<Float>(Float(com.x), Float(com.y), Float(com.z), Float(mass))
        nodes[me].link.x = Int32(nodes.count)            // the node after this subtree
    }
    build(0, n, 0, centre, half)
    nodes[nodes.count - 1].link.x = Int32(nodes.count) // fixed below
    // the last node of the whole tree ends the walk
    for k in 0..<nodes.count where nodes[k].link.x >= Int32(nodes.count) { nodes[k].link.x = -1 }
    return (order, nodes)
}

// ------------------------------------------------------------------------------------------------ set-up
let dev = MTLCreateSystemDefaultDevice()!
/// GPU tree leaf: a node of last - first < LEAF is summed body by body. Env LEAF, 1 to 255, default 4 (round 10's
/// sweep: within 9-16 % of leaf 1 at 1e6 bodies, without leaf 1's loss of accuracy near 1000 bodies). It is compiled
/// into the kernels at start-up, so a new value costs one shader compile, not a rebuild of this program.
let defaultLeaf = 4
let leafSize: Int = {
    let e = ProcessInfo.processInfo.environment["LEAF"] ?? "", s = e.isEmpty ? String(defaultLeaf) : e
    guard let v = Int(s), (1...255).contains(v) else { fatalError("LEAF must be an integer from 1 to 255, got \(s)") }
    return v
}()
let lib = try! dev.makeLibrary(source: "#define LEAF \(leafSize)\n" + source, options: nil)
let queue = dev.makeCommandQueue()!
/// The walk kernels' arguments (MSL BhArgs); eps2 = softening squared of body-body pairs, 0 unless set.
struct BhArgs { var n: UInt32; var first: UInt32; var theta2: Float; var pad: UInt32; var eps2: Float = 0; var p1: UInt32 = 0; var p2: UInt32 = 0; var p3: UInt32 = 0 }
let softEps = Float(ProcessInfo.processInfo.environment["EPS"] ?? "0") ?? 0
func pipe(_ name: String) -> MTLComputePipelineState { try! dev.makeComputePipelineState(function: lib.makeFunction(name: name)!) }
let pTiled = pipe("tiled"), pSplit = pipe("split"), pReduce = pipe("reduce"), pBh = pipe("bh")
let pBInit = pipe("bounds_init"), pBounds = pipe("bounds"), pMorton = pipe("morton"), pHist = pipe("rs_hist")
let pScatter = pipe("rs_scatter"), pGather = pipe("gather"), pNodes = pipe("nodes_build"), pBh2 = pipe("bh2"), pRelink = pipe("relink")
let pPack = pipe("pack_nodes"), pBh2p = pipe("bh2p"), pKick = pipe("kick_drift"), pBhg = pipe("bhg"), pQClear = pipe("quad_clear"), pQUp = pipe("quad_up"), pBh2q = pipe("bh2q")
let pScanU = (pipe("scan_block_u"), pipe("scan_add_u")), pScanL = (pipe("scan_block_l"), pipe("scan_add_l"))

func gpuTime(_ encode: (MTLComputeCommandEncoder) -> Void) -> Double {
    let cb = queue.makeCommandBuffer()!
    let e = cb.makeComputeCommandEncoder()!
    encode(e); e.endEncoding(); cb.commit(); cb.waitUntilCompleted()
    precondition(cb.status == .completed, "command buffer failed: \(String(describing: cb.error))")
    return cb.gpuEndTime - cb.gpuStartTime
}

let args = Array(CommandLine.arguments.dropFirst())
let methods = (args.count > 0 ? args[0] : "tiled,split,bh").split(separator: ",").map(String.init)
let sizes = args.count > 1 ? args[1].split(separator: ",").map { Int($0)! } : [10, 100, 1000, 10000, 100000]
let budget = args.count > 2 ? Double(args[2])! : 30.0
let dist = args.count > 3 ? args[3] : "cube"
let offsetRadii = args.count > 4 ? Double(args[4])! : 0.0
let outDir = ProcessInfo.processInfo.environment["OUT"] ?? "results/round7"
try? FileManager.default.createDirectory(atPath: outDir, withIntermediateDirectories: true)
if !FileManager.default.fileExists(atPath: outDir + "/metal.jsonl") { FileManager.default.createFile(atPath: outDir + "/metal.jsonl", contents: nil) }
let log = FileHandle(forWritingAtPath: outDir + "/metal.jsonl")!
log.seekToEndOfFile()
func emit(_ s: String) { log.write((s + "\n").data(using: .utf8)!); print(s); fflush(stdout) }

/// Error of `acc` (f32, in original body order) on up to 2,000 sampled bodies against the f64 direct sum:
/// relative (|a - a_ref| / |a_ref|: max, median) and against the typical force (|a - a_ref| / median |a_ref|: max).
/// The relative error is large where a body's net force nearly cancels (near the middle of a uniform cube), so the
/// second is the one that says how far a body's path would go wrong.
func accuracy(_ x: [SIMD3<Double>], _ m: [Double], _ acc: [SIMD3<Float>]) -> (Double, Double, Double) {
    let n = x.count, step = max(1, n / 2000)
    let count = (n + step - 1) / step
    var errs = [Double](repeating: .nan, count: count), mags = [Double](repeating: .nan, count: count)
    errs.withUnsafeMutableBufferPointer { eb in
        mags.withUnsafeMutableBufferPointer { mb in
            DispatchQueue.concurrentPerform(iterations: count) { s in
                let i = s * step
                var a = SIMD3<Double>.zero
                for j in 0..<n where j != i { let d = x[j] - x[i]; let r2 = (d * d).sum(); a += d * (m[j] / (r2 * r2.squareRoot())) }
                let g = SIMD3<Double>(acc[i]) - a
                eb[s] = (g * g).sum().squareRoot(); mb[s] = (a * a).sum().squareRoot()
            }
        }
    }
    let rel = zip(errs, mags).map { $0 / $1 }.filter { $0.isFinite }.sorted()
    let typical = median(mags)
    return (rel.last ?? .nan, rel[rel.count / 2], (errs.max() ?? .nan) / typical)
}

/// Round 8: every buffer of the GPU tree build for n bodies, and its encoding. Stages: "keys" (bounds, Morton
/// codes), "sort" (4 radix passes), "sums" (gather into Morton order, prefix sums), "nodes" (Karras build).
final class GpuTree {
    let n: Int, blocks: Int
    let bb, keysA, valsA, keysB, valsB, hist, pms, q, nodes, rope, parent, cnt, quad, packed: MTLBuffer
    let tempsU: [MTLBuffer], tempsL: [MTLBuffer]
    static func temps(_ len: Int, _ elem: Int) -> [MTLBuffer] {
        var out: [MTLBuffer] = [], l = len
        repeat { let nb = (l + 1023) / 1024; out.append(dev.makeBuffer(length: max(nb, 1) * elem, options: .storageModePrivate)!); l = nb } while l > 1
        return out
    }
    init(_ n: Int) {
        self.n = n; blocks = (n + 1023) / 1024
        func buf(_ len: Int, _ shared: Bool = false) -> MTLBuffer { dev.makeBuffer(length: max(len, 16), options: shared ? .storageModeShared : .storageModePrivate)! }
        bb = buf(32, true); keysA = buf(4 * n, true); valsA = buf(4 * n, true); keysB = buf(4 * n); valsB = buf(4 * n)
        hist = buf(4 * 256 * blocks); pms = buf(16 * n); q = buf(8 * 4 * (n + 1), true)
        nodes = buf(MemoryLayout<Node>.stride * max(n - 1, 1), true); rope = buf(4 * n, true)
        parent = buf(4 * 2 * n); cnt = buf(4 * max(n - 1, 1)); quad = buf(32 * max(n - 1, 1), true); packed = buf(32 * max(n - 1, 1))
        tempsU = GpuTree.temps(256 * blocks, 4); tempsL = GpuTree.temps(4 * (n + 1), 8)
    }
    func scan(_ e: MTLComputeCommandEncoder, _ a: MTLBuffer, _ len: Int, _ temps: [MTLBuffer], _ level: Int, _ p: (MTLComputePipelineState, MTLComputePipelineState)) {
        var l = UInt32(len)
        let nb = (len + 1023) / 1024
        e.setComputePipelineState(p.0); e.setBuffer(a, offset: 0, index: 0); e.setBuffer(temps[level], offset: 0, index: 1); e.setBytes(&l, length: 4, index: 2)
        e.dispatchThreadgroups(MTLSize(width: nb, height: 1, depth: 1), threadsPerThreadgroup: MTLSize(width: 256, height: 1, depth: 1))
        if nb > 1 {
            e.memoryBarrier(scope: .buffers)
            scan(e, temps[level], nb, temps, level + 1, p)
            e.memoryBarrier(scope: .buffers)
            e.setComputePipelineState(p.1); e.setBuffer(a, offset: 0, index: 0); e.setBuffer(temps[level], offset: 0, index: 1); e.setBytes(&l, length: 4, index: 2)
            e.dispatchThreads(MTLSize(width: len, height: 1, depth: 1), threadsPerThreadgroup: MTLSize(width: 256, height: 1, depth: 1))
        }
    }
    func encode(_ e: MTLComputeCommandEncoder, _ input: MTLBuffer, stages: Set<String> = ["keys", "sort", "sums", "nodes"]) {
        var nn = UInt32(n)
        let t256 = MTLSize(width: 256, height: 1, depth: 1)
        func threads(_ k: Int) -> MTLSize { MTLSize(width: k, height: 1, depth: 1) }
        if stages.contains("keys") {
            e.setComputePipelineState(pBInit); e.setBuffer(bb, offset: 0, index: 0)
            e.dispatchThreads(threads(8), threadsPerThreadgroup: MTLSize(width: 8, height: 1, depth: 1))
            e.memoryBarrier(scope: .buffers)
            e.setComputePipelineState(pBounds); e.setBuffer(input, offset: 0, index: 0); e.setBuffer(bb, offset: 0, index: 1); e.setBytes(&nn, length: 4, index: 2)
            e.dispatchThreads(threads(n), threadsPerThreadgroup: t256)
            e.memoryBarrier(scope: .buffers)
            e.setComputePipelineState(pMorton); e.setBuffer(input, offset: 0, index: 0); e.setBuffer(bb, offset: 0, index: 1)
            e.setBuffer(keysA, offset: 0, index: 2); e.setBuffer(valsA, offset: 0, index: 3); e.setBytes(&nn, length: 4, index: 4)
            e.dispatchThreads(threads(n), threadsPerThreadgroup: t256)
            e.memoryBarrier(scope: .buffers)
        }
        if stages.contains("sort") {
            struct SortArgs { var n: UInt32; var shift: UInt32; var blocks: UInt32; var pad: UInt32 }
            var (ki, vi, ko, vo) = (keysA, valsA, keysB, valsB)
            for pass in 0..<4 {
                var sa = SortArgs(n: nn, shift: UInt32(8 * pass), blocks: UInt32(blocks), pad: 0)
                e.setComputePipelineState(pHist); e.setBuffer(ki, offset: 0, index: 0); e.setBuffer(hist, offset: 0, index: 1)
                e.setBytes(&sa, length: 16, index: 2)
                e.dispatchThreadgroups(threads(blocks), threadsPerThreadgroup: t256)
                e.memoryBarrier(scope: .buffers)
                scan(e, hist, 256 * blocks, tempsU, 0, pScanU)
                e.memoryBarrier(scope: .buffers)
                e.setComputePipelineState(pScatter); e.setBuffer(ki, offset: 0, index: 0); e.setBuffer(vi, offset: 0, index: 1)
                e.setBuffer(ko, offset: 0, index: 2); e.setBuffer(vo, offset: 0, index: 3); e.setBuffer(hist, offset: 0, index: 4)
                e.setBytes(&sa, length: 16, index: 5)
                e.dispatchThreadgroups(threads(blocks), threadsPerThreadgroup: t256)
                e.memoryBarrier(scope: .buffers)
                (ki, vi, ko, vo) = (ko, vo, ki, vi)
            }
        }
        if stages.contains("sums") {
            e.setComputePipelineState(pGather); e.setBuffer(input, offset: 0, index: 0); e.setBuffer(valsA, offset: 0, index: 1)
            e.setBuffer(bb, offset: 0, index: 2); e.setBuffer(pms, offset: 0, index: 3); e.setBuffer(q, offset: 0, index: 4); e.setBytes(&nn, length: 4, index: 5)
            e.dispatchThreads(threads(n + 1), threadsPerThreadgroup: t256)
            e.memoryBarrier(scope: .buffers)
            scan(e, q, 4 * (n + 1), tempsL, 0, pScanL)
            e.memoryBarrier(scope: .buffers)
        }
        if stages.contains("nodes") {
            e.setComputePipelineState(pNodes); e.setBuffer(keysA, offset: 0, index: 0); e.setBuffer(q, offset: 0, index: 1)
            e.setBuffer(bb, offset: 0, index: 2); e.setBuffer(nodes, offset: 0, index: 3); e.setBuffer(rope, offset: 0, index: 4); e.setBytes(&nn, length: 4, index: 5)
            e.setBuffer(parent, offset: 0, index: 6)
            e.dispatchThreads(threads(n), threadsPerThreadgroup: t256)
            e.memoryBarrier(scope: .buffers)
        }
        if stages.contains("quad") {
            e.setComputePipelineState(pQClear); e.setBuffer(cnt, offset: 0, index: 0); e.setBytes(&nn, length: 4, index: 1)
            e.dispatchThreads(threads(max(n - 1, 1)), threadsPerThreadgroup: t256)
            e.memoryBarrier(scope: .buffers)
            e.setComputePipelineState(pQUp); e.setBuffer(nodes, offset: 0, index: 0); e.setBuffer(pms, offset: 0, index: 1)
            e.setBuffer(parent, offset: 0, index: 2); e.setBuffer(cnt, offset: 0, index: 3); e.setBuffer(quad, offset: 0, index: 4)
            e.setBytes(&nn, length: 4, index: 5)
            e.dispatchThreads(threads(n), threadsPerThreadgroup: t256)
            e.memoryBarrier(scope: .buffers)
        }
        if stages.contains("relink") {
            e.setComputePipelineState(pRelink); e.setBuffer(nodes, offset: 0, index: 0); e.setBuffer(rope, offset: 0, index: 1); e.setBytes(&nn, length: 4, index: 2)
            e.dispatchThreads(threads(n), threadsPerThreadgroup: t256)
            e.memoryBarrier(scope: .buffers)
        }
        if stages.contains("pack") {
            e.setComputePipelineState(pPack); e.setBuffer(nodes, offset: 0, index: 0); e.setBuffer(packed, offset: 0, index: 1); e.setBytes(&nn, length: 4, index: 2)
            e.dispatchThreads(threads(max(n - 1, 1)), threadsPerThreadgroup: t256)
            e.memoryBarrier(scope: .buffers)
        }
    }
    /// Structure check on the CPU: keys sorted, the order a permutation, and a walk that opens every node visits
    /// every body once, in order; the root's mass is the total. Returns "ok" or what failed.
    func check(_ m: [Double]) -> String {
        let k = keysA.contents().bindMemory(to: UInt32.self, capacity: n)
        let v = valsA.contents().bindMemory(to: UInt32.self, capacity: n)
        var seen = [Bool](repeating: false, count: n)
        for i in 0..<n {
            if i > 0 && k[i] < k[i - 1] { return "keys not sorted at \(i)" }
            let j = Int(v[i]); if j >= n || seen[j] { return "order not a permutation at \(i)" }; seen[j] = true
        }
        let nd = nodes.contents().bindMemory(to: Node.self, capacity: max(n - 1, 1))
        let rp = rope.contents().bindMemory(to: Int32.self, capacity: n)
        var at = 0, kk: Int32 = 0, steps = 0
        while kk != -1 {
            steps += 1; if steps > 4 * n + 8 { return "walk does not end" }
            if kk < -1 { let j = Int(-(kk + 2)); if j != at { return "body \(j) visited where \(at) expected" }; at += 1; kk = rp[j]; continue }
            let node = nd[Int(kk)]
            if node.link.z - node.link.y < Int32(leafSize) {
                if Int(node.link.y) != at { return "leaf starts at \(node.link.y) where \(at) expected" }
                at = Int(node.link.z) + 1; kk = node.link.x
            } else { kk = node.link.w }
        }
        if at != n { return "walk saw \(at) of \(n) bodies" }
        let total = m.reduce(0, +)
        if n > 1 && abs(Double(nd[0].com_m.w) - total) > 1e-5 * total { return "root mass \(nd[0].com_m.w) against \(total)" }
        return "ok"
    }
}

/// One method at one size: (GPU seconds a pass, extra JSON).
func run(_ method: String, _ x: [SIMD3<Double>], _ m: [Double]) -> (Double, String, [SIMD3<Float>]) {
    let n = x.count
    var centre = SIMD3<Double>.zero
    if method != "raw" { var mt = 0.0; for i in 0..<n { centre += x[i] * m[i]; mt += m[i] }; centre /= mt }
    let inB = dev.makeBuffer(length: 16 * n, options: .storageModeShared)!
    let outB = dev.makeBuffer(length: 16 * n, options: .storageModeShared)!
    var nn = UInt32(n)
    var extra = ""
    var order: [Int] = Array(0..<n)
    let isTreeWalk = method.contains("bh") || method.hasPrefix("gbo") || method.hasPrefix("ggo") || method.hasPrefix("gq") || method.hasPrefix("gp") || method.hasPrefix("gfq") || method.hasPrefix("fbo") || method.hasPrefix("fqo") || method == "fcheck"
    func reps(_ one: Double) -> Int { one > 0.3 ? 2 : (one > 0.03 ? 5 : 15) }

    var pass: () -> Double
    switch method {
    case "tiled", "raw":
        let p = inB.contents().bindMemory(to: SIMD4<Float>.self, capacity: n)
        for i in 0..<n { let r = x[i] - centre; p[i] = SIMD4<Float>(Float(r.x), Float(r.y), Float(r.z), Float(m[i])) }
        pass = {
            var total = 0.0, first = 0
            while first < n {
                let count = min(65536, n - first); var f = UInt32(first)
                total += gpuTime { e in
                    e.setComputePipelineState(pTiled); e.setBuffer(inB, offset: 0, index: 0); e.setBuffer(outB, offset: 0, index: 1)
                    e.setBytes(&nn, length: 4, index: 2); e.setBytes(&f, length: 4, index: 3)
                    e.dispatchThreadgroups(MTLSize(width: (count + 255) / 256, height: 1, depth: 1), threadsPerThreadgroup: MTLSize(width: 256, height: 1, depth: 1))
                }
                first += count
            }
            return total
        }
    case "split":
        let p = inB.contents().bindMemory(to: SIMD4<Float>.self, capacity: n)
        for i in 0..<n { let r = x[i] - centre; p[i] = SIMD4<Float>(Float(r.x), Float(r.y), Float(r.z), Float(m[i])) }
        struct SplitArgs { var n: UInt32; var slices: UInt32; var len: UInt32 }
        // sweep S: 1, 2, 4, ... while each slice keeps at least 64 sources
        var best = (s: 1, t: Double.infinity)
        var sweep: [String] = []
        var S = 1
        var partialB: MTLBuffer? = nil
        func once(_ S: Int) -> Double {
            if partialB == nil || partialB!.length < 16 * n * S { partialB = dev.makeBuffer(length: 16 * n * S, options: .storageModePrivate)! }
            let len = (n + S - 1) / S
            var a = SplitArgs(n: UInt32(n), slices: UInt32(S), len: UInt32(len))
            return gpuTime { e in
                e.setComputePipelineState(pSplit); e.setBuffer(inB, offset: 0, index: 0); e.setBuffer(partialB, offset: 0, index: 1)
                e.setBytes(&a, length: MemoryLayout<SplitArgs>.stride, index: 2)
                e.dispatchThreadgroups(MTLSize(width: (n + 255) / 256, height: S, depth: 1), threadsPerThreadgroup: MTLSize(width: 256, height: 1, depth: 1))
                e.memoryBarrier(scope: .buffers)
                e.setComputePipelineState(pReduce); e.setBuffer(partialB, offset: 0, index: 0); e.setBuffer(outB, offset: 0, index: 1)
                e.setBytes(&a, length: MemoryLayout<SplitArgs>.stride, index: 2)
                e.dispatchThreads(MTLSize(width: n, height: 1, depth: 1), threadsPerThreadgroup: MTLSize(width: 256, height: 1, depth: 1))
            }
        }
        while true {
            let w0 = now(); while now() - w0 < 0.1 { _ = once(S) }
            let t = median((0..<7).map { _ in once(S) })
            sweep.append("\"\(S)\": \(fmt(t * 1e3))")
            if t < best.t { best = (S, t) }
            if t > 1.3 * best.t || n / (2 * S) < 64 || S >= 1024 || 16 * n * 2 * S > 1 << 30 { break }
            S *= 2
        }
        let bs = best.s
        extra = "\"slices\": \(bs), \"sweep_ms\": {\(sweep.joined(separator: ", "))}, "
        pass = { once(bs) }
    case let mm where mm.hasPrefix("bh"):
        let theta = mm == "bh" ? 0.5 : Double(mm.dropFirst(2))!   // bh, bh0.7
        let t0 = now()
        let rel = x.map { $0 - centre }
        let (ord, nodes) = buildTree(rel, m, leaf: 16)
        let build = now() - t0
        order = ord
        let p = inB.contents().bindMemory(to: SIMD4<Float>.self, capacity: n)
        for k in 0..<n { let j = ord[k]; let r = rel[j]; p[k] = SIMD4<Float>(Float(r.x), Float(r.y), Float(r.z), Float(m[j])) }
        let nodeB = dev.makeBuffer(bytes: nodes, length: MemoryLayout<Node>.stride * nodes.count, options: .storageModeShared)!
        extra = "\"theta\": \(theta), \"nodes\": \(nodes.count), \"tree_build_ms_cpu\": \(fmt(build * 1e3)), \"tree_mb\": \(fmt(Double(MemoryLayout<Node>.stride * nodes.count) / 1e6)), "
        pass = {
            var total = 0.0, first = 0
            while first < n {
                let count = min(262144, n - first)
                var a = BhArgs(n: UInt32(n), first: UInt32(first), theta2: Float(theta * theta), pad: 0)
                total += gpuTime { e in
                    e.setComputePipelineState(pBh); e.setBuffer(inB, offset: 0, index: 0); e.setBuffer(outB, offset: 0, index: 1)
                    e.setBuffer(nodeB, offset: 0, index: 2); e.setBytes(&a, length: MemoryLayout<BhArgs>.stride, index: 3)
                    e.dispatchThreads(MTLSize(width: count, height: 1, depth: 1), threadsPerThreadgroup: MTLSize(width: 128, height: 1, depth: 1))
                }
                first += count
            }
            return total
        }
    case let mm where mm.hasPrefix("gbh") || mm.hasPrefix("gbo") || mm.hasPrefix("ggo") || mm.hasPrefix("gqo") || mm.hasPrefix("gqd") || mm.hasPrefix("gpo") || mm.hasPrefix("gpq") || mm.hasPrefix("gfq"):
        let theta = mm.count == 3 ? 0.5 : Double(mm.dropFirst(3))!   // gbh, gbh0.7, gbo, gbo0.7, ggo, ggo0.7
        let octMode: UInt32 = mm.hasPrefix("gbh") ? 0 : 1
        let packedWalk = mm.hasPrefix("gp")
        let walkPipe = packedWalk ? pBh2p : (mm.hasPrefix("ggo") ? pBhg : (mm.hasPrefix("gq") || mm.hasPrefix("gfq") ? pBh2q : pBh2))
        let groupLog2 = UInt32(ProcessInfo.processInfo.environment["GROUP"].flatMap { Int($0) }.map { Int(log2(Double($0))) } ?? 5)
        let p = inB.contents().bindMemory(to: SIMD4<Float>.self, capacity: n)
        for i in 0..<n { let r = x[i] - centre; p[i] = SIMD4<Float>(Float(r.x), Float(r.y), Float(r.z), Float(m[i])) }
        let g = GpuTree(n)
        func buildTime(_ stages: Set<String>) -> Double { gpuTime { e in g.encode(e, inB, stages: stages) } }
        let stageList = mm.hasPrefix("gfq") ? ["keys", "sort", "sums", "nodes", "quad", "relink"]
            : mm.hasPrefix("gpq") ? ["keys", "sort", "sums", "nodes", "quad", "relink", "pack"]
            : mm.hasPrefix("gpo") ? ["keys", "sort", "sums", "nodes", "relink", "pack"]
            : mm.hasPrefix("gq") ? ["keys", "sort", "sums", "nodes", "quad", "relink"]
            : (octMode == 1 ? ["keys", "sort", "sums", "nodes", "relink"] : ["keys", "sort", "sums", "nodes"])
        let all = Set(stageList)
        _ = buildTime(all)
        let w0 = now(); while now() - w0 < 0.2 { _ = buildTime(all) }
        let reps = n > 300_000 ? 9 : 15
        let tb = median((0..<reps).map { _ in buildTime(all) })
        var stageMs: [String] = []
        for st in stageList where st != "relink" { stageMs.append("\"\(st)\": \(fmt(median((0..<reps).map { _ in buildTime([st]) }) * 1e3))") }
        if octMode == 1 { stageMs.append("\"relink\": \(fmt(median((0..<reps).map { _ in buildTime(["nodes", "relink"]) - buildTime(["nodes"]) }) * 1e3))") }
        _ = buildTime(all)                                   // leave a full, consistent tree in the buffers
        let ok = g.check(m)
        if ok != "ok" { emit("{\"method\": \"\(method)\", \"n\": \(n), \"check_failed\": \"\(ok)\"}") }
        let v = g.valsA.contents().bindMemory(to: UInt32.self, capacity: n)
        order = (0..<n).map { Int(v[$0]) }
        extra = "\"theta\": \(theta), \"leaf\": \(leafSize), \"nodes\": \(n - 1), \"tree_build_ms_gpu\": \(fmt(tb * 1e3)), \"build_stages_ms\": {\(stageMs.joined(separator: ", "))}, \"check\": \"\(ok)\", " + (mm.hasPrefix("ggo") ? "\"group\": \(1 << groupLog2), " : "")
        if (mm.hasPrefix("gq") || mm.hasPrefix("gpq")) && n > 1 {   // check: the root's Q against a direct f64 sum over the bodies
            var M = 0.0, c = SIMD3<Double>.zero
            for i in 0..<n { let b = SIMD3<Double>(Double(p[i].x), Double(p[i].y), Double(p[i].z)); M += Double(p[i].w); c += Double(p[i].w) * b }
            c /= M
            var d1 = SIMD3<Double>.zero, d2 = SIMD3<Double>.zero
            for i in 0..<n { let d = SIMD3<Double>(Double(p[i].x), Double(p[i].y), Double(p[i].z)) - c, mm2 = Double(p[i].w), r2 = (d * d).sum()
                d1 += mm2 * (3 * d * d - r2); d2 += mm2 * 3 * SIMD3<Double>(d.x * d.y, d.x * d.z, d.y * d.z) }
            let qg = g.quad.contents().bindMemory(to: SIMD4<Float>.self, capacity: 2)
            let gq = [Double(qg[0].x), Double(qg[0].y), Double(qg[0].z), Double(qg[0].w), Double(qg[1].x), Double(qg[1].y)]
            let cq = [d1.x, d1.y, d1.z, d2.x, d2.y, d2.z]
            let scale = cq.map { abs($0) }.max()! + 1e-300
            let err = zip(gq, cq).map { abs($0 - $1) }.max()! / scale
            extra += "\"root_quad_rel_err\": \(fmt(err, "%.2e")), "
        }
        if ProcessInfo.processInfo.environment["CORRUPT_TREE"] == "1" {   // test of the walk's step cap: every rope back
            let nd = g.nodes.contents().bindMemory(to: Node.self, capacity: max(n - 1, 1))   // to the root, so no walk ends
            for k in 0..<max(n - 1, 1) { nd[k].link.x = 0 }
            extra += "\"corrupted_for_test\": true, "
        }
        pass = {
            var total = 0.0, first = 0
            while first < n {
                let count = min(262144, n - first)
                var a = BhArgs(n: UInt32(n), first: UInt32(first), theta2: Float(theta * theta), pad: packedWalk ? (mm.hasPrefix("gpq") ? 2 : 0) : (mm.hasPrefix("ggo") ? groupLog2 : (mm.hasPrefix("gqd") ? 1 : (mm.hasPrefix("gqo") || mm.hasPrefix("gfq") ? 0 : octMode))), p1: mm.hasPrefix("gfq") ? 1 : 0)
                total += gpuTime { e in
                    e.setComputePipelineState(walkPipe); e.setBuffer(g.pms, offset: 0, index: 0); e.setBuffer(outB, offset: 0, index: 1)
                    e.setBuffer(packedWalk ? g.packed : g.nodes, offset: 0, index: 2); e.setBytes(&a, length: MemoryLayout<BhArgs>.stride, index: 3)
                    e.setBuffer(g.rope, offset: 0, index: 4); e.setBuffer(g.quad, offset: 0, index: 5)
                    e.dispatchThreads(MTLSize(width: count, height: 1, depth: 1), threadsPerThreadgroup: MTLSize(width: 128, height: 1, depth: 1))
                }
                first += count
            }
            return total
        }
    case let mm where mm.hasPrefix("fbo") || mm.hasPrefix("fqo") || mm == "fcheck" || mm == "flong":
        // A whole frame on the GPU, nothing read back: tree build (+ quadrupoles for fqo), walk, kick-drift, in one
        // command buffer. fcheck: 50 steps of fqo0.7 against an f64 direct-sum leapfrog on the CPU from the same start.
        let check = mm == "fcheck", long = mm == "flong"
        let theta = check ? 0.7 : (long ? 0.8 : (mm.count == 3 ? 0.5 : Double(mm.dropFirst(3))!))
        let quadOn = check || long || mm.hasPrefix("fqo")
        let p = inB.contents().bindMemory(to: SIMD4<Float>.self, capacity: n)
        var start = [SIMD4<Float>](repeating: .zero, count: n)
        for i in 0..<n { let r = x[i] - centre; start[i] = SIMD4<Float>(Float(r.x), Float(r.y), Float(r.z), Float(m[i])) }
        let g = GpuTree(n)
        let velB = dev.makeBuffer(length: 16 * n, options: .storageModeShared)!
        let stages: Set<String> = quadOn ? ["keys", "sort", "sums", "nodes", "quad", "relink"] : ["keys", "sort", "sums", "nodes", "relink"]
        let dt: Float = 1e-3
        func reset() { for i in 0..<n { p[i] = start[i] }; memset(velB.contents(), 0, 16 * n) }
        func frame() -> Double {
            gpuTime { e in
                g.encode(e, inB, stages: stages)
                var first = 0
                while first < n {
                    let count = min(262144, n - first)
                    var a = BhArgs(n: UInt32(n), first: UInt32(first), theta2: Float(theta * theta), pad: quadOn ? 0 : 1, eps2: softEps * softEps)
                    e.setComputePipelineState(quadOn ? pBh2q : pBh2); e.setBuffer(g.pms, offset: 0, index: 0); e.setBuffer(outB, offset: 0, index: 1)
                    e.setBuffer(g.nodes, offset: 0, index: 2); e.setBytes(&a, length: MemoryLayout<BhArgs>.stride, index: 3)
                    e.setBuffer(g.rope, offset: 0, index: 4); e.setBuffer(g.quad, offset: 0, index: 5)
                    e.dispatchThreads(MTLSize(width: count, height: 1, depth: 1), threadsPerThreadgroup: MTLSize(width: 128, height: 1, depth: 1))
                    first += count
                }
                e.memoryBarrier(scope: .buffers)
                var ndt = SIMD2<Float>(Float(bitPattern: UInt32(n)), dt)
                e.setComputePipelineState(pKick); e.setBuffer(inB, offset: 0, index: 0); e.setBuffer(velB, offset: 0, index: 1)
                e.setBuffer(outB, offset: 0, index: 2); e.setBuffer(g.valsA, offset: 0, index: 3); e.setBytes(&ndt, length: 8, index: 4)
                e.dispatchThreads(MTLSize(width: n, height: 1, depth: 1), threadsPerThreadgroup: MTLSize(width: 256, height: 1, depth: 1))
            }
        }
        if long, let secs = ProcessInfo.processInfo.environment["SECONDS_LOOP"].flatMap({ Double($0) }) {
            // a paced loop: one frame every 1/PACE s (default 120 Hz) for SECONDS_LOOP seconds, no reset, softening EPS;
            // GPU time of each frame, summarised every 10 s (median, p95, the share over the 1/PACE budget).
            // Round 14: also the wall time of each frame (commit to completion, what the player waits on), and a summary
            // of the frames from MEASURE_FROM to MEASURE_TO s (default the whole run) for runs beside CPU work in
            // another process. FRAME_QOS (ui, in, df, ut, bg) sets this thread's QoS class; LOOP_RESET=1 starts every
            // frame from the same state (outside the timing), so the load stays the same; LABEL tags the line.
            let pace = Double(ProcessInfo.processInfo.environment["PACE"] ?? "120") ?? 120
            let env = ProcessInfo.processInfo.environment
            let mFrom = Double(env["MEASURE_FROM"] ?? "0") ?? 0, mTo = Double(env["MEASURE_TO"] ?? "1e9") ?? 1e9
            let loopReset = env["LOOP_RESET"] == "1"
            let qosNames: [String: qos_class_t] = ["ui": QOS_CLASS_USER_INTERACTIVE, "in": QOS_CLASS_USER_INITIATED, "df": QOS_CLASS_DEFAULT, "ut": QOS_CLASS_UTILITY, "bg": QOS_CLASS_BACKGROUND]
            let frameQos = env["FRAME_QOS"] ?? ""
            if let q = qosNames[frameQos] { pthread_set_qos_class_self_np(q, 0) }
            reset()
            var wins: [String] = [], win: [Double] = [], winWall: [Double] = [], w0 = now(), missed = 0
            var mGpu: [Double] = [], mWall: [Double] = [], mMissed = 0
            let t0 = now(); var next = t0
            while now() - t0 < secs {
                if loopReset { reset() }
                let f0 = now()
                let gt = frame()
                let wall = now() - f0
                win.append(gt); winWall.append(wall)
                let el = f0 - t0
                let inWindow = el >= mFrom && el < mTo
                if inWindow { mGpu.append(gt); mWall.append(wall) }
                next += 1 / pace
                let wait = next - now()
                if wait > 0 { usleep(UInt32(wait * 1e6)) } else { missed += 1; if inWindow { mMissed += 1 }; next = now() }
                if now() - w0 >= 10 {
                    let sorted = win.sorted(), sw = winWall.sorted()
                    wins.append("{\"t\": \(fmt(w0 - t0, "%.0f")), \"frames\": \(win.count), \"gpu_ms_median\": \(fmt(median(win) * 1e3)), \"gpu_ms_p95\": \(fmt(sorted[Int(0.95 * Double(sorted.count - 1))] * 1e3)), \"wall_ms_median\": \(fmt(median(winWall) * 1e3)), \"wall_ms_p99\": \(fmt(sw[Int(0.99 * Double(sw.count - 1))] * 1e3)), \"over_budget\": \(fmt(Double(win.filter { $0 > 1 / pace }.count) / Double(win.count), "%.3f")), \"wall_over_budget\": \(fmt(Double(winWall.filter { $0 > 1 / pace }.count) / Double(winWall.count), "%.3f")), \"missed_ticks\": \(missed)}")
                    win = []; winWall = []; w0 = now(); missed = 0
                }
            }
            var summary = "null"
            if !mWall.isEmpty {
                let sg = mGpu.sorted(), sw = mWall.sorted()
                let q = { (v: [Double], f: Double) in v[Int(f * Double(v.count - 1))] * 1e3 }
                summary = "{\"from_s\": \(mFrom), \"to_s\": \(min(mTo, secs)), \"frames\": \(sw.count), \"gpu_ms_median\": \(fmt(q(sg, 0.5))), \"gpu_ms_p99\": \(fmt(q(sg, 0.99))), \"wall_ms_median\": \(fmt(q(sw, 0.5))), \"wall_ms_p99\": \(fmt(q(sw, 0.99))), \"wall_ms_max\": \(fmt(sw.last! * 1e3)), \"wall_over_budget\": \(sw.filter { $0 > 1 / pace }.count), \"missed_ticks\": \(mMissed)}"
            }
            extra = "\"label\": \"\(env["LABEL"] ?? "")\", \"frame_qos\": \"\(frameQos)\", \"loop_reset\": \(loopReset), \"eps\": \(softEps), \"pace_hz\": \(pace), \"seconds\": \(secs), \"dt\": \(dt), \"measured\": \(summary), \"windows\": [\(wins.joined(separator: ", "))], "
        } else if long {
            // FRAMES frames (default 2000) with no reset, softening EPS: frame time and the root box every 10 % of the run
            let frames = Int(ProcessInfo.processInfo.environment["FRAMES"] ?? "2000") ?? 2000
            reset()
            var marks: [String] = []
            var window: [Double] = []
            for f in 1...frames {
                window.append(frame())
                if f % max(frames / 10, 1) == 0 {
                    let bbp = g.bb.contents().bindMemory(to: Int32.self, capacity: 6)
                    func unord(_ b: Int32) -> Float { Float(bitPattern: UInt32(bitPattern: b >= 0 ? b : b ^ 0x7fffffff)) }
                    let ext = (0..<3).map { unord(bbp[3 + $0]) - unord(bbp[$0]) }.max()!
                    marks.append("{\"frame\": \(f), \"frame_ms\": \(fmt(median(window) * 1e3)), \"root_side\": \(fmt(Double(ext)))}")
                    window = []
                }
            }
            extra = "\"eps\": \(softEps), \"frames\": \(frames), \"dt\": \(dt), \"run\": [\(marks.joined(separator: ", "))], "
        } else if check {
            reset()
            let steps = 50
            for _ in 0..<steps { _ = frame() }
            // CPU: the same kick-drift in f64 with the exact direct sum, from the same f32 start
            var xs = start.map { SIMD3<Double>(Double($0.x), Double($0.y), Double($0.z)) }, vs = [SIMD3<Double>](repeating: .zero, count: n)
            let ms = start.map { Double($0.w) }
            for _ in 0..<steps {
                var a = [SIMD3<Double>](repeating: .zero, count: n)
                DispatchQueue.concurrentPerform(iterations: n) { i in
                    var s = SIMD3<Double>.zero
                    for j in 0..<n where j != i { let d = xs[j] - xs[i]; let r2 = (d * d).sum(); s += d * (ms[j] / (r2 * r2.squareRoot())) }
                    a[i] = s
                }
                for i in 0..<n { vs[i] += a[i] * Double(dt); xs[i] += vs[i] * Double(dt) }
            }
            // per body: |GPU - CPU| over that body's own displacement; the median, and the share above 1 % (close pairs
            // without softening are chaotic, so a few bodies part ways whatever the force error)
            var ratio: [Double] = []
            for i in 0..<n {
                let gp = SIMD3<Double>(Double(p[i].x), Double(p[i].y), Double(p[i].z))
                let s0 = SIMD3<Double>(Double(start[i].x), Double(start[i].y), Double(start[i].z))
                let dv = ((gp - xs[i]) * (gp - xs[i])).sum().squareRoot(), ds = ((xs[i] - s0) * (xs[i] - s0)).sum().squareRoot()
                ratio.append(dv / max(ds, 1e-30))
            }
            let over = Double(ratio.filter { $0 > 0.01 }.count) / Double(n)
            extra = "\"steps\": \(steps), \"dt\": \(dt), \"median_dev_over_disp\": \(fmt(median(ratio), "%.3e")), \"share_over_1pct\": \(fmt(over, "%.4f")), "
        } else {
            // every timed frame starts from the same state (reset on the CPU, outside the GPU time): without softening,
            // hundreds of steps from rest fling a few close pairs far out, the root box grows and the tree degenerates
            func timedFrame() -> Double { reset(); return frame() }
            _ = timedFrame()
            let w0 = now(); while now() - w0 < 0.2 { _ = timedFrame() }
            let tf = median((0..<(n > 300_000 ? 9 : 15)).map { _ in timedFrame() })
            extra = "\"theta\": \(theta), \"quad\": \(quadOn), \"frame_ms\": \(fmt(tf * 1e3)), \"fits_120hz_frame\": \(tf < 0.00833), "
        }
        // the force check below: one frame from the start, whose acc (Morton order) belongs to the start positions
        reset(); _ = frame()
        let v = g.valsA.contents().bindMemory(to: UInt32.self, capacity: n)
        order = (0..<n).map { Int(v[$0]) }
        pass = { 0 }
    default: fatalError("unknown method \(method)")
    }
    let one = pass()
    // warm-up: keep the GPU busy for 0.2 s first, so that short passes are not timed at idle clocks
    let w0 = now(); while now() - w0 < 0.2 { _ = pass() }
    let t = median((0..<reps(one)).map { _ in pass() })
    let o = outB.contents().bindMemory(to: SIMD4<Float>.self, capacity: n)
    var acc = [SIMD3<Float>](repeating: .zero, count: n)
    for k in 0..<n { acc[order[k]] = SIMD3<Float>(o[k].x, o[k].y, o[k].z) }
    if isTreeWalk { extra += "\"walk_capped\": \((0..<n).filter { o[$0].w != 0 }.count), " }   // walks that hit the step cap
    return (t, extra, acc)
}

emit("{\"device\": \"\(dev.name)\", \"dist\": \"\(dist)\", \"offset_radii\": \(offsetRadii)}")
for method in methods {
    var last: (Int, Double)? = nil
    for n in sizes {
        let isBh = method.contains("bh") || method.hasPrefix("gbo") || method.hasPrefix("ggo") || method.hasPrefix("gq") || method.hasPrefix("gp") || method.hasPrefix("gfq") || method.hasPrefix("fbo") || method.hasPrefix("fqo") || method == "fcheck"
        let work = { (k: Int) -> Double in isBh ? Double(k) * log2(Double(max(k, 2))) : Double(k) * Double(k) }
        if method == "split" && n > 300_000 { emit("{\"method\": \"split\", \"n\": \(n), \"skipped\": \"above 3e5 the best split is one slice (= tiled)\"}"); break }
        if let (pn, pt) = last, pt * work(n) / work(pn) > budget {
            emit("{\"method\": \"\(method)\", \"n\": \(n), \"skipped\": \"estimated \(fmt(pt * work(n) / work(pn))) s > budget \(budget) s\"}")
            break
        }
        let (state, risky) = sysmon()
        if risky { emit("{\"method\": \"\(method)\", \"n\": \(n), \"stopped\": \(state)}"); break }
        let (x, m) = bodies(n, dist, offsetRadii: offsetRadii)
        let (t, extra, acc) = run(method, x, m)
        let (emax, emed, etyp) = accuracy(x, m, acc)
        let (after, _) = sysmon()
        emit("{\"method\": \"\(method)\", \"n\": \(n), \"dist\": \"\(dist)\", \"offset_radii\": \(offsetRadii), \"gpu_ms\": \(fmt(t * 1e3)), \(extra)\"rel_max\": \(fmt(emax, "%.3e")), \"rel_median\": \(fmt(emed, "%.3e")), \"err_over_typical_max\": \(fmt(etyp, "%.3e")), \"fits_120hz\": \(t < 0.00833), \"system_before\": \(state), \"system_after\": \(after)}")
        last = (n, t)
    }
}
