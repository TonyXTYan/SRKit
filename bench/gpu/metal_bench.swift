// Native Metal benchmark for the batch workloads (round 6), in f32 on the GPU, checked against f64 on the CPU.
//
//   swiftc -O -o gpu/metal_bench gpu/metal_bench.swift -framework Metal && gpu/metal_bench [workload] [sizes] [budget s]
//
// Workloads: `ab` (aberration and Doppler of n star directions, the f32 form of optics::Aberration), `vx` (the
// past-light-cone meeting of n vertices of one inertial ship, the f32 form of body::InertialView), `nb` (Newtonian
// forces of n bodies, one direct-sum pass, tiled through threadgroup memory). The ramp runs the sizes in order and,
// before each, runs tools/sysmon.sh and stops if it reports risk (exit 3), or if the pass estimated from the size
// before is over the budget. Each N-body pass is split into command buffers of at most `targets_per_cb` bodies, so
// that no one command buffer runs for long (a GPU that is busy for seconds stalls the display).
//
// Times: `kernel` is GPU time (MTLCommandBuffer gpuStartTime to gpuEndTime, summed over the pass's command buffers),
// the median of several passes; `wall` is CPU wall time for one pass including writing the inputs into the shared
// buffer and reading every output back (on Apple silicon both are plain memory: the buffers are
// storageModeShared). Appends JSON lines to results/scale/metal.jsonl.
import Foundation
import Metal

let source = """
#include <metal_stdlib>
using namespace metal;

struct AbParams { float3 f; float ep; float em; uint n; };
kernel void aberrate(device const float4 *dirs [[buffer(0)]], device float4 *out [[buffer(1)]],
                     constant AbParams &p [[buffer(2)]], uint i [[thread_position_in_grid]]) {
    if (i >= p.n) return;
    float3 n = normalize(dirs[i].xyz);
    float3 f = p.f;
    float a = p.ep * length_squared(n + f) * 0.25f;
    float b = p.em * length_squared(n - f) * 0.25f;
    float d = a + b;
    float3 perp = cross(f, cross(n, f));
    out[i] = float4((f * (a - b) + perp) / d, d);
}

struct VxParams { float3 r0; float3 r1; float3 r2; float3 x0; float3 n; float3 v; float3 ex;
                  float t0; float g; float omvv; float shrink; float ep; float em; float et; uint count; };
kernel void seen(device const float4 *xi [[buffer(0)]], device float4 *out [[buffer(1)]],
                 constant VxParams &p [[buffer(2)]], uint i [[thread_position_in_grid]]) {
    if (i >= p.count) return;
    float3 a = xi[i].xyz;
    float3 r = float3(dot(p.r0, a), dot(p.r1, a), dot(p.r2, a));
    float3 p0 = p.x0 + r - p.n * (dot(r, p.n) * p.shrink);
    float3 w0 = p.ex - (p0 + p.v * (p.et - p.t0));
    float ww = length_squared(w0);
    float wv = dot(w0, p.v);
    float s = sqrt(wv * wv + p.omvv * ww);
    float u = wv >= 0.0f ? (wv + s) / p.omvv : ww / (s - wv);
    float t = p.et - u;
    float3 x = p0 + p.v * (t - p.t0);
    float3 k = normalize(p.ex - x);
    float den = p.em * length_squared(k + p.n) * 0.25f + p.ep * length_squared(k - p.n) * 0.25f;
    out[2 * i] = float4(x, t);
    out[2 * i + 1] = float4(k, 1.0f / den);
}

// Newtonian accelerations, G = 1, no softening (j = i masked), for targets first .. first + count.
constant uint TILE = 256;
kernel void newton(device const float4 *pm [[buffer(0)]], device float4 *acc [[buffer(1)]],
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
            float r2 = length_squared(d);
            float inv = rsqrt(r2);
            float w = r2 > 0.0f ? q.w * inv * inv * inv : 0.0f;
            s += d * w;
        }
        threadgroup_barrier(mem_flags::mem_threadgroup);
    }
    if (i < n) acc[i] = float4(s, 0.0f);
}
"""

// ------------------------------------------------------------------------------------------------------- helpers
func uniform(_ count: Int, _ seed: UInt64) -> [Double] {
    var s = seed
    return (0..<count).map { _ in
        s ^= s << 13; s ^= s >> 7; s ^= s << 17
        return Double(s >> 11) / Double(UInt64(1) << 53)
    }
}
func median(_ v: [Double]) -> Double { let s = v.sorted(); return s[s.count / 2] }
func sysmon() -> (String, Bool) {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/bin/bash")
    p.arguments = ["tools/sysmon.sh"]
    let pipe = Pipe(); p.standardOutput = pipe
    try! p.run(); p.waitUntilExit()
    let s = String(data: pipe.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8)!.trimmingCharacters(in: .whitespacesAndNewlines)
    return (s, p.terminationStatus == 3)
}
func now() -> Double { Double(DispatchTime.now().uptimeNanoseconds) / 1e9 }
func rssMB() -> Double {
    var info = mach_task_basic_info()
    var count = mach_msg_type_number_t(MemoryLayout<mach_task_basic_info>.size) / 4
    let kr = withUnsafeMutablePointer(to: &info) {
        $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { task_info(mach_task_self_, task_flavor_t(MACH_TASK_BASIC_INFO), $0, &count) }
    }
    return kr == KERN_SUCCESS ? Double(info.resident_size) / 1048576 : 0
}
struct Stats { var max = 0.0; var vals: [Double] = []
    mutating func add(_ x: Double) { if x.isFinite { vals.append(x); max = Swift.max(max, x) } }
    var med: Double { vals.isEmpty ? .nan : median(vals) } }
func fmt(_ x: Double) -> String { String(format: "%.3e", x) }

// ---------------------------------------------------------------------------------------------------- set-up
let dev = MTLCreateSystemDefaultDevice()!
let lib = try! dev.makeLibrary(source: source, options: nil)
let queue = dev.makeCommandQueue()!
func pipe(_ name: String) -> MTLComputePipelineState { try! dev.makeComputePipelineState(function: lib.makeFunction(name: name)!) }
let pAb = pipe("aberrate"), pVx = pipe("seen"), pNb = pipe("newton")

let args = Array(CommandLine.arguments.dropFirst())
let which = args.count > 0 ? args[0] : "ab,vx,nb"
let sizes = args.count > 1 ? args[1].split(separator: ",").map { Int($0)! } : [10, 100, 1000, 10000, 100000, 1000000]
let budget = args.count > 2 ? Double(args[2])! : 30.0
if !FileManager.default.fileExists(atPath: "results/scale/metal.jsonl") { FileManager.default.createFile(atPath: "results/scale/metal.jsonl", contents: nil, attributes: nil) } // append, never truncate
let log = FileHandle(forWritingAtPath: "results/scale/metal.jsonl")!
log.seekToEndOfFile()
func emit(_ s: String) { log.write((s + "\n").data(using: .utf8)!); print(s) }
emit("{\"device\": \"\(dev.name)\", \"max_threadgroup_mem\": \(dev.maxThreadgroupMemoryLength), \"recommended_working_set_gb\": \(String(format: "%.1f", Double(dev.recommendedMaxWorkingSetSize) / 1e9)), \"has_unified_memory\": \(dev.hasUnifiedMemory)}")

/// Runs `encode` in one command buffer per call, returns GPU seconds.
func gpuTime(_ encode: (MTLComputeCommandEncoder) -> Void) -> Double {
    let cb = queue.makeCommandBuffer()!
    let e = cb.makeComputeCommandEncoder()!
    encode(e); e.endEncoding(); cb.commit(); cb.waitUntilCompleted()
    precondition(cb.status == .completed, "command buffer failed: \(String(describing: cb.error))")
    return cb.gpuEndTime - cb.gpuStartTime
}
func grid(_ e: MTLComputeCommandEncoder, _ p: MTLComputePipelineState, _ n: Int) {
    e.setComputePipelineState(p)
    e.dispatchThreads(MTLSize(width: n, height: 1, depth: 1), threadsPerThreadgroup: MTLSize(width: min(256, p.maxTotalThreadsPerThreadgroup), height: 1, depth: 1))
}

// ------------------------------------------------------------------------------------------------- workloads
struct AbParams { var f: SIMD3<Float>; var ep: Float; var em: Float; var n: UInt32 }
struct VxParams { var r0, r1, r2, x0, n, v, ex: SIMD3<Float>; var t0, g, omvv, shrink, ep, em, et: Float; var count: UInt32 }

/// One measured step: (kernel seconds per pass, wall seconds per pass, accuracy JSON fragment)
func runAb(_ n: Int) -> (Double, Double, String) {
    let u = uniform(2 * n, 0x9E37_79B9_7F4A_7C15)
    var dirs = [SIMD3<Double>](); dirs.reserveCapacity(n)
    for i in 0..<n { let z = 2 * u[2 * i] - 1, a = 2 * Double.pi * u[2 * i + 1], r = (1 - z * z).squareRoot(); dirs.append(SIMD3(r * cos(a), r * sin(a), z)) }
    let inB = dev.makeBuffer(length: 16 * n, options: .storageModeShared)!
    let outB = dev.makeBuffer(length: 16 * n, options: .storageModeShared)!
    let w = SIMD3<Double>(0.6, -0.4, 0.5); let phi = (w * w).sum().squareRoot(); let f = w / phi
    var p = AbParams(f: SIMD3<Float>(f), ep: Float(exp(phi)), em: Float(exp(-phi)), n: UInt32(n))
    func pass(_ k: Int = 1, upload: Bool = true) -> Double {
        if upload { let ptr = inB.contents().bindMemory(to: SIMD4<Float>.self, capacity: n)
        for i in 0..<n { ptr[i] = SIMD4<Float>(SIMD3<Float>(dirs[i]), 0) } }
        return gpuTime { e in e.setBuffer(inB, offset: 0, index: 0); e.setBuffer(outB, offset: 0, index: 1); e.setBytes(&p, length: MemoryLayout<AbParams>.stride, index: 2); for _ in 0..<k { grid(e, pAb, n) } }
    }
    _ = pass()
    var k: [Double] = [], wl: [Double] = []
    for _ in 0..<9 {
        let t = now(); k.append(pass())
        let o = outB.contents().bindMemory(to: SIMD4<Float>.self, capacity: n); var sink: Float = 0
        for i in stride(from: 0, to: n, by: 1) { sink += o[i].w }
        wl.append(now() - t); if sink.isNaN { print("nan") }
    }
    let steady = median((0..<5).map { _ in (pass(64, upload: false) - pass(1, upload: false)) / 63 })
    // accuracy against the same formula in f64, from the f32-rounded input (as BATCH.md round 5) and from the f64 input
    let o = outB.contents().bindMemory(to: SIMD4<Float>.self, capacity: n)
    var ang = Stats(), dop = Stats()
    for i in stride(from: 0, to: n, by: max(1, n / 200_000)) {
        let nn = dirs[i] / (dirs[i] * dirs[i]).sum().squareRoot()
        let a = exp(phi) * ((nn + f) * (nn + f)).sum() * 0.25, b = exp(-phi) * ((nn - f) * (nn - f)).sum() * 0.25, d = a + b
        let c = SIMD3(nn.y * f.z - nn.z * f.y, nn.z * f.x - nn.x * f.z, nn.x * f.y - nn.y * f.x)
        let perp = SIMD3(f.y * c.z - f.z * c.y, f.z * c.x - f.x * c.z, f.x * c.y - f.y * c.x)
        let ref = (f * (a - b) + perp) / d
        let g = SIMD3<Double>(Double(o[i].x), Double(o[i].y), Double(o[i].z))
        let dd = g - ref
        ang.add(2 * asin((dd * dd).sum().squareRoot() / 2)); dop.add(abs(Double(o[i].w) - d) / d)
    }
    return (median(k), median(wl), "\"kernel_steady_ms\": \(String(format: "%.5f", steady * 1e3)), \"angle_rad_max\": \(fmt(ang.max)), \"angle_rad_median\": \(fmt(ang.med)), \"doppler_rel_max\": \(fmt(dop.max)), \"doppler_rel_median\": \(fmt(dop.med)), \"ref\": \"same formula in f64 from the f64 directions, phi = \(String(format: "%.3f", phi))\"")
}

func runVx(_ n: Int) -> (Double, Double, String) {
    let u = uniform(3 * n, 0x2545_F491_4F6C_DD1D)
    var xs = [SIMD3<Double>](); xs.reserveCapacity(n)
    for i in 0..<n { xs.append(SIMD3(20 * (u[3 * i] - 0.5), 3 * (u[3 * i + 1] - 0.5), 3 * (u[3 * i + 2] - 0.5))) }
    let w = SIMD3<Double>(-0.9, 0.2, 0); let phi = (w * w).sum().squareRoot(); let g = cosh(phi), gb = sinh(phi)
    let nn = w / phi, v = nn * (gb / g), x0 = SIMD3<Double>(400, 30, 0), omvv = 1 / (g * g), shrink = 1 - 1 / g
    let ep = exp(phi), em = exp(-phi), et = 1500.0
    var p = VxParams(r0: [1, 0, 0], r1: [0, 1, 0], r2: [0, 0, 1], x0: SIMD3<Float>(x0), n: SIMD3<Float>(nn), v: SIMD3<Float>(v), ex: [0, 0, 0],
                     t0: 0, g: Float(g), omvv: Float(omvv), shrink: Float(shrink), ep: Float(ep), em: Float(em), et: Float(et), count: UInt32(n))
    let inB = dev.makeBuffer(length: 16 * n, options: .storageModeShared)!
    let outB = dev.makeBuffer(length: 32 * n, options: .storageModeShared)!
    func pass(_ k: Int = 1, upload: Bool = true) -> Double {
        if upload { let ptr = inB.contents().bindMemory(to: SIMD4<Float>.self, capacity: n)
        for i in 0..<n { ptr[i] = SIMD4<Float>(SIMD3<Float>(xs[i]), 0) } }
        return gpuTime { e in e.setBuffer(inB, offset: 0, index: 0); e.setBuffer(outB, offset: 0, index: 1); e.setBytes(&p, length: MemoryLayout<VxParams>.stride, index: 2); for _ in 0..<k { grid(e, pVx, n) } }
    }
    _ = pass()
    var k: [Double] = [], wl: [Double] = []
    for _ in 0..<9 {
        let t = now(); k.append(pass())
        let o = outB.contents().bindMemory(to: SIMD4<Float>.self, capacity: 2 * n); var sink: Float = 0
        for i in 0..<n { sink += o[2 * i + 1].w }
        wl.append(now() - t); if sink.isNaN { print("nan") }
    }
    let steady = median((0..<5).map { _ in (pass(64, upload: false) - pass(1, upload: false)) / 63 })
    let o = outB.contents().bindMemory(to: SIMD4<Float>.self, capacity: 2 * n)
    var et_ = Stats(), ka = Stats(), dp = Stats()
    for i in stride(from: 0, to: n, by: max(1, n / 200_000)) {
        let r = xs[i]
        let p0 = x0 + r - nn * ((r * nn).sum() * shrink)
        let w0 = SIMD3<Double>(0, 0, 0) - (p0 + v * et)
        let ww = (w0 * w0).sum(), wv = (w0 * v).sum(), s = (wv * wv + omvv * ww).squareRoot()
        let uu = wv >= 0 ? (wv + s) / omvv : ww / (s - wv)
        let t = et - uu, x = p0 + v * t, d = -x, k = d / (d * d).sum().squareRoot()
        let den = em * ((k + nn) * (k + nn)).sum() * 0.25 + ep * ((k - nn) * (k - nn)).sum() * 0.25
        et_.add(abs(Double(o[2 * i].w) - t))
        let gk = SIMD3<Double>(Double(o[2 * i + 1].x), Double(o[2 * i + 1].y), Double(o[2 * i + 1].z)) - k
        ka.add(2 * asin((gk * gk).sum().squareRoot() / 2)); dp.add(abs(Double(o[2 * i + 1].w) - 1 / den) * den)
    }
    return (median(k), median(wl), "\"kernel_steady_ms\": \(String(format: "%.5f", steady * 1e3)), \"emit_t_abs_max\": \(fmt(et_.max)), \"emit_t_abs_median\": \(fmt(et_.med)), \"k_rad_max\": \(fmt(ka.max)), \"k_rad_median\": \(fmt(ka.med)), \"doppler_rel_max\": \(fmt(dp.max)), \"doppler_rel_median\": \(fmt(dp.med)), \"ref\": \"InertialView formula in f64\"")
}

let targetsPerCB = 65536
func runNb(_ n: Int, offset: Double = 0, recentre: Bool = false, reps: Int = 0) -> (Double, Double, String) {
    let u = uniform(6 * n, 0x0123_4567_89AB_CDEF ^ UInt64(n))
    let rad = cbrt(Double(n))
    var pos = [SIMD3<Double>](), m = [Double]()
    pos.reserveCapacity(n); m.reserveCapacity(n)
    for i in 0..<n {
        let r = { (k: Int) in 2 * u[6 * i + k] - 1 }
        m.append(1 + 0.5 * u[6 * i]); pos.append(SIMD3(offset * rad, 0, 0) + SIMD3(r(0), r(1), r(2)) * rad)
    }
    let centre = recentre ? SIMD3<Double>(offset * rad, 0, 0) : .zero
    let inB = dev.makeBuffer(length: 16 * n, options: .storageModeShared)!
    let outB = dev.makeBuffer(length: 16 * n, options: .storageModeShared)!
    var nn = UInt32(n)
    func pass() -> Double {
        let ptr = inB.contents().bindMemory(to: SIMD4<Float>.self, capacity: n)
        for i in 0..<n { ptr[i] = SIMD4<Float>(SIMD3<Float>(pos[i] - centre), Float(m[i])) }
        var total = 0.0
        var first = 0
        while first < n {
            let count = min(targetsPerCB, n - first)
            var f = UInt32(first)
            total += gpuTime { e in
                e.setBuffer(inB, offset: 0, index: 0); e.setBuffer(outB, offset: 0, index: 1)
                e.setBytes(&nn, length: 4, index: 2); e.setBytes(&f, length: 4, index: 3)
                e.setComputePipelineState(pNb)
                let tg = 256
                e.dispatchThreadgroups(MTLSize(width: (count + tg - 1) / tg, height: 1, depth: 1), threadsPerThreadgroup: MTLSize(width: tg, height: 1, depth: 1))
            }
            first += count
        }
        return total
    }
    let t1 = now(); let k1 = pass(); let w1 = now() - t1
    let r = reps > 0 ? reps : (k1 > 0.3 ? 2 : 9)
    var k = [k1], wl = [w1]
    for _ in 0..<r { let t = now(); k.append(pass()); wl.append(now() - t) }
    // accuracy on up to 2,000 sampled bodies, against the direct sum in f64
    let o = outB.contents().bindMemory(to: SIMD4<Float>.self, capacity: n)
    var rel = Stats()
    let step = max(1, n / 2000)
    DispatchQueue.concurrentPerform(iterations: (n + step - 1) / step) { _ in }
    var errs = [Double](repeating: .nan, count: (n + step - 1) / step)
    errs.withUnsafeMutableBufferPointer { eb in
        DispatchQueue.concurrentPerform(iterations: eb.count) { s in
            let i = s * step
            var a = SIMD3<Double>.zero
            for j in 0..<n where j != i { let d = pos[j] - pos[i]; let r2 = (d * d).sum(); a += d * (m[j] / (r2 * r2.squareRoot())) }
            let g = SIMD3<Double>(Double(o[i].x), Double(o[i].y), Double(o[i].z)) - a
            eb[s] = (g * g).sum().squareRoot() / (a * a).sum().squareRoot()
        }
    }
    for e in errs { rel.add(e) }
    let tag = offset == 0 ? "about the origin" : (recentre ? "\(Int(offset)) radii out, re-centred before f32" : "\(Int(offset)) radii out, raw coordinates")
    return (median(k), median(wl), "\"rel_max\": \(fmt(rel.max)), \"rel_median\": \(fmt(rel.med)), \"where\": \"\(tag)\", \"ref\": \"direct sum in f64, \(errs.count) sampled bodies\"")
}

// ------------------------------------------------------------------------------------------------------ ramp
for wl in which.split(separator: ",").map(String.init) {
    if wl == "nb-offset" {
        for (off, rc) in [(1000.0, false), (1000.0, true)] {
            let (k, _, acc) = runNb(4096, offset: off, recentre: rc)
            emit("{\"workload\": \"nb\", \"n\": 4096, \"kernel_ms\": \(String(format: "%.4f", k * 1e3)), \(acc)}")
        }
        continue
    }
    var last: (Int, Double)? = nil
    for n in sizes {
        let work = { (n: Int) -> Double in wl == "nb" ? Double(n) * Double(n) : Double(n) }
        if let (m, wsec) = last, wsec * work(n) / work(m) > budget {
            emit("{\"workload\": \"\(wl)\", \"n\": \(n), \"skipped\": \"estimated \(String(format: "%.1f", wsec * work(n) / work(m))) s a pass > budget \(budget) s\"}")
            break
        }
        let (state, risky) = sysmon()
        if risky { emit("{\"workload\": \"\(wl)\", \"n\": \(n), \"stopped\": \(state)}"); break }
        let (k, w, acc) = wl == "ab" ? runAb(n) : wl == "vx" ? runVx(n) : runNb(n)
        let items = wl == "nb" ? Double(n) * Double(n - 1) / 2 : Double(n)
        let item = wl == "ab" ? "star" : wl == "vx" ? "vertex" : "pair"
        let (after, _) = sysmon()
        emit("{\"workload\": \"\(wl)\", \"n\": \(n), \"item\": \"\(item)\", \"kernel_ms\": \(String(format: "%.5f", k * 1e3)), \"wall_ms\": \(String(format: "%.5f", w * 1e3)), \"ns_per_item_kernel\": \(String(format: "%.5f", k * 1e9 / items)), \"ns_per_item_wall\": \(String(format: "%.5f", w * 1e9 / items)), \"rss_mb\": \(String(format: "%.0f", rssMB())), \(acc), \"system_before\": \(state), \"system_after\": \(after)}")
        last = (n, w)
    }
}
