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
struct BhArgs { uint n; uint first; float theta2; uint pad; };
kernel void bh(device const float4 *pm [[buffer(0)]], device float4 *acc [[buffer(1)]],
               device const Node *nodes [[buffer(2)]], constant BhArgs &a [[buffer(3)]],
               uint gid [[thread_position_in_grid]]) {
    uint i = a.first + gid;
    if (i >= a.n) return;
    float3 p = pm[i].xyz;
    float3 s = float3(0.0f);
    int k = 0;
    while (k >= 0) {
        Node nd = nodes[k];
        if (nd.link.y >= 0) {                       // leaf: every body in it
            for (int b = nd.link.y; b < nd.link.y + nd.link.z; b++) {
                float4 q = pm[b];
                float3 d = q.xyz - p;
                float r2 = dot(d, d);
                float inv = rsqrt(r2);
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
    acc[i] = float4(s, 0.0f);
}
"""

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
let lib = try! dev.makeLibrary(source: source, options: nil)
let queue = dev.makeCommandQueue()!
func pipe(_ name: String) -> MTLComputePipelineState { try! dev.makeComputePipelineState(function: lib.makeFunction(name: name)!) }
let pTiled = pipe("tiled"), pSplit = pipe("split"), pReduce = pipe("reduce"), pBh = pipe("bh")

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
try? FileManager.default.createDirectory(atPath: "results/round7", withIntermediateDirectories: true)
if !FileManager.default.fileExists(atPath: "results/round7/metal.jsonl") { FileManager.default.createFile(atPath: "results/round7/metal.jsonl", contents: nil) }
let log = FileHandle(forWritingAtPath: "results/round7/metal.jsonl")!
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
        struct BhArgs { var n: UInt32; var first: UInt32; var theta2: Float; var pad: UInt32 }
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
    default: fatalError("unknown method \(method)")
    }
    let one = pass()
    // warm-up: keep the GPU busy for 0.2 s first, so that short passes are not timed at idle clocks
    let w0 = now(); while now() - w0 < 0.2 { _ = pass() }
    let t = median((0..<reps(one)).map { _ in pass() })
    let o = outB.contents().bindMemory(to: SIMD4<Float>.self, capacity: n)
    var acc = [SIMD3<Float>](repeating: .zero, count: n)
    for k in 0..<n { acc[order[k]] = SIMD3<Float>(o[k].x, o[k].y, o[k].z) }
    return (t, extra, acc)
}

emit("{\"device\": \"\(dev.name)\", \"dist\": \"\(dist)\", \"offset_radii\": \(offsetRadii)}")
for method in methods {
    var last: (Int, Double)? = nil
    for n in sizes {
        let isBh = method.hasPrefix("bh")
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
