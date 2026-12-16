//! Scaling cases (round 6): the batch workloads at sizes from 10 to 10⁶ items, through every CPU path.
//!
//! * `ab/*`: aberration and Doppler of `n` star directions for one observer.
//! * `vx/*`: the past-light-cone meeting of `n` vertices of one inertial ship.
//! * `nb/*`: Newtonian accelerations of `n` bodies, one force pass.
//! * `pn/*`: Newtonian + 1PN accelerations (SRKit's `accelerations` with `with_1pn`).
//!
//! Paths: `scalar` is one SRKit call per item; `prepared` is SRKit's batch API (`Aberration::apply_many`,
//! `InertialView::seen_many`, `nbody::accelerations`); `soa64` and `soa32` are the same formulas written here over
//! structure-of-arrays in `f64` and `f32`, so that the compiler can vectorise them (NEON: two `f64` or four `f32`
//! lanes; `simd128` on wasm likewise); `_mt` splits the same loop over every core with rayon (native only).
//! The `soa32` kernels are the CPU twins of the GPU kernels in `gpu/` and `web/`: same formula, same `f32`.
//! [`accuracy`] measures every fast path against the `f64` SRKit path.
use core::hint::black_box;
use srkit_core::{
    body::{InertialView, RigidBody, Sight},
    lorentz::Quat,
    optics::{self, Aberration, SeenDirection},
    Event, Vec3,
};
use srkit_gravity::nbody::{accelerations, Body, Params};
use std::sync::Mutex;

pub const CASES: &[(&str, &str)] = &[
    ("ab/scalar", "star"),
    ("ab/prepared", "star"),
    ("ab/soa64", "star"),
    ("ab/soa32", "star"),
    ("ab/prepared_mt", "star"),
    ("ab/soa32_mt", "star"),
    ("vx/scalar", "vertex"),
    ("vx/prepared", "vertex"),
    ("vx/soa32", "vertex"),
    ("vx/prepared_mt", "vertex"),
    ("vx/soa32_mt", "vertex"),
    ("nb/srkit", "pair"),
    ("nb/soa64", "pair"),
    ("nb/soa32", "pair"),
    ("nb/soa64_mt", "pair"),
    ("nb/soa32_mt", "pair"),
    ("nb/simd64", "pair"),
    ("nb/simd32", "pair"),
    ("nb/simd64_mt", "pair"),
    ("nb/simd32_mt", "pair"),
    ("pn/srkit", "body"),
    ("nb/exact64", "pair"),
];

/// Items one pass of `case` at size `n` is reported over: stars, vertices, unordered pairs or bodies.
pub fn items(case: usize, n: usize) -> f64 {
    match CASES[case].1 {
        "pair" => (n as f64) * (n as f64 - 1.0) / 2.0,
        _ => n as f64,
    }
}
pub fn threaded(case: usize) -> bool {
    CASES[case].0.ends_with("_mt")
}

// ---------------------------------------------------------------------------------------------------------- inputs

fn uniform(count: usize, seed: u64) -> Vec<f64> {
    let mut state = seed;
    (0..count)
        .map(|_| {
            state ^= state << 13;
            state ^= state >> 7;
            state ^= state << 17;
            (state >> 11) as f64 / (1u64 << 53) as f64
        })
        .collect()
}
/// `n` directions uniform on the sphere.
pub fn stars(n: usize) -> Vec<Vec3> {
    let u = uniform(2 * n, 0x9E37_79B9_7F4A_7C15);
    (0..n)
        .map(|i| {
            let z = 2.0 * u[2 * i] - 1.0;
            let a = core::f64::consts::TAU * u[2 * i + 1];
            let r = (1.0 - z * z).sqrt();
            Vec3::new(r * a.cos(), r * a.sin(), z)
        })
        .collect()
}
/// `n` vertex offsets in a 20 × 3 × 3 box (the ship of the drawing benchmarks).
pub fn offsets(n: usize) -> Vec<Vec3> {
    let u = uniform(3 * n, 0x2545_F491_4F6C_DD1D);
    (0..n)
        .map(|i| {
            Vec3::new(
                20.0 * (u[3 * i] - 0.5),
                3.0 * (u[3 * i + 1] - 0.5),
                3.0 * (u[3 * i + 2] - 0.5),
            )
        })
        .collect()
}
/// `n` bodies, G = 1, c = 100: masses 1 to 1.5 in a ball of radius `n^(1/3)` (constant density) about `centre`.
pub fn cluster(n: usize, centre: Vec3) -> Vec<Body> {
    let u = uniform(6 * n, 0x0123_4567_89AB_CDEF ^ n as u64);
    let s = (n as f64).cbrt();
    (0..n)
        .map(|i| {
            let r = |k: usize| 2.0 * u[6 * i + k] - 1.0;
            Body::new(
                1.0 + 0.5 * u[6 * i],
                centre + Vec3::new(r(0), r(1), r(2)) * s,
                Vec3::new(r(3), r(4), r(5)) * 0.3,
            )
        })
        .collect()
}
pub const W: Vec3 = Vec3::new(0.6, -0.4, 0.5);
pub fn ship() -> RigidBody {
    RigidBody::inertial(
        0.0,
        Vec3::new(400.0, 30.0, 0.0),
        Vec3::new(-0.9, 0.2, 0.0),
        Quat::IDENTITY,
    )
}
pub const EYE: Event = Event::new(1500.0, Vec3::ZERO);

// ---------------------------------------------------------------------------------------- structure-of-arrays kernels

/// Structure of arrays in `f64` and `f32`.
#[derive(Default, Clone)]
pub struct Soa<T> {
    pub x: Vec<T>,
    pub y: Vec<T>,
    pub z: Vec<T>,
}
impl Soa<f64> {
    pub fn from(v: &[Vec3]) -> Self {
        Self {
            x: v.iter().map(|p| p.x).collect(),
            y: v.iter().map(|p| p.y).collect(),
            z: v.iter().map(|p| p.z).collect(),
        }
    }
    pub fn zeros(n: usize) -> Self {
        Self {
            x: vec![0.0; n],
            y: vec![0.0; n],
            z: vec![0.0; n],
        }
    }
}
impl Soa<f32> {
    pub fn from(v: &[Vec3]) -> Self {
        Self {
            x: v.iter().map(|p| p.x as f32).collect(),
            y: v.iter().map(|p| p.y as f32).collect(),
            z: v.iter().map(|p| p.z as f32).collect(),
        }
    }
    pub fn zeros(n: usize) -> Self {
        Self {
            x: vec![0.0; n],
            y: vec![0.0; n],
            z: vec![0.0; n],
        }
    }
}

/// The prepared aberration (`optics::Aberration::unit`), for unit input directions, in a float type `T`.
macro_rules! aberration_kernel {
    ($name:ident, $t:ty) => {
        /// Seen directions into `o` and Doppler factors into `dop`, for unit directions `n`. `f` is the unit
        /// direction of motion and `ep`, `em` are `e^±φ`.
        #[inline(never)]
        pub fn $name(
            f: [$t; 3],
            ep: $t,
            em: $t,
            n: (&[$t], &[$t], &[$t]),
            o: (&mut [$t], &mut [$t], &mut [$t]),
            dop: &mut [$t],
        ) {
            let len =
                n.0.len()
                    .min(n.1.len())
                    .min(n.2.len())
                    .min(o.0.len())
                    .min(o.1.len())
                    .min(o.2.len())
                    .min(dop.len());
            let (nx, ny, nz) = (&n.0[..len], &n.1[..len], &n.2[..len]);
            let (ox, oy, oz, dop) = (
                &mut o.0[..len],
                &mut o.1[..len],
                &mut o.2[..len],
                &mut dop[..len],
            );
            let [fx, fy, fz] = f;
            for i in 0..len {
                let (x, y, z) = (nx[i], ny[i], nz[i]);
                let inv = 1.0 / (x * x + y * y + z * z).sqrt();
                let (x, y, z) = (x * inv, y * inv, z * inv);
                let (px, py, pz) = (x + fx, y + fy, z + fz);
                let (mx, my, mz) = (x - fx, y - fy, z - fz);
                let a = ep * (px * px + py * py + pz * pz) * 0.25;
                let b = em * (mx * mx + my * my + mz * mz) * 0.25;
                let d = a + b;
                // f × (n × f)
                let (cx, cy, cz) = (y * fz - z * fy, z * fx - x * fz, x * fy - y * fx);
                let (qx, qy, qz) = (fy * cz - fz * cy, fz * cx - fx * cz, fx * cy - fy * cx);
                let r = 1.0 / d;
                ox[i] = (fx * (a - b) + qx) * r;
                oy[i] = (fy * (a - b) + qy) * r;
                oz[i] = (fz * (a - b) + qz) * r;
                dop[i] = d;
            }
        }
    };
}
aberration_kernel!(aberrate_soa64, f64);
aberration_kernel!(aberrate_soa32, f32);

/// The constants of `InertialView` in `f32` for the benchmark's ship ([`ship`]: inertial, unrotated), for the
/// `vx/soa32` kernel; `gpu/` and `web/` build the same constants.
#[derive(Clone, Copy, Debug)]
pub struct View32 {
    pub rot: [[f32; 3]; 3],
    pub x0: [f32; 3],
    pub n: [f32; 3],
    pub v: [f32; 3],
    pub t0: f32,
    pub g: f32,
    pub one_minus_vv: f32,
    pub shrink: f32,
    pub ep: f32,
    pub em: f32,
}
impl View32 {
    pub fn new(body: &RigidBody) -> Self {
        let w = Vec3::new(-0.9, 0.2, 0.0);
        let _ = body;
        let phi = w.norm();
        let (g, gb) = (phi.cosh(), phi.sinh());
        let n = w / phi;
        let v = n * (gb / g);
        let x0 = Vec3::new(400.0, 30.0, 0.0);
        Self {
            rot: [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]],
            x0: [x0.x as f32, x0.y as f32, x0.z as f32],
            n: [n.x as f32, n.y as f32, n.z as f32],
            v: [v.x as f32, v.y as f32, v.z as f32],
            t0: 0.0,
            g: g as f32,
            one_minus_vv: (1.0 / (g * g)) as f32,
            shrink: (1.0 - 1.0 / g) as f32,
            ep: phi.exp() as f32,
            em: (-phi).exp() as f32,
        }
    }
}
/// Output of the vertex kernels: emission time, emission position, light direction and Doppler.
#[derive(Default, Clone)]
pub struct VxOut32 {
    pub t: Vec<f32>,
    pub x: Soa<f32>,
    pub k: Soa<f32>,
    pub doppler: Vec<f32>,
}
impl VxOut32 {
    pub fn new(n: usize) -> Self {
        Self {
            t: vec![0.0; n],
            x: Soa::<f32>::zeros(n),
            k: Soa::<f32>::zeros(n),
            doppler: vec![0.0; n],
        }
    }
}
/// `InertialView::seen` in `f32` for vertices `xi[lo..hi]` (outputs indexed from 0), observer event `(et, ex)`.
#[allow(clippy::type_complexity)]
#[inline(never)]
pub fn seen_soa32(
    vw: &View32,
    xi: &Soa<f32>,
    et: f32,
    ex: [f32; 3],
    lo: usize,
    out: (
        &mut [f32],
        &mut [f32],
        &mut [f32],
        &mut [f32],
        &mut [f32],
        &mut [f32],
        &mut [f32],
        &mut [f32],
    ),
) {
    let (ot, oxx, oxy, oxz, okx, oky, okz, od) = out;
    let len = ot
        .len()
        .min(oxx.len())
        .min(oxy.len())
        .min(oxz.len())
        .min(okx.len())
        .min(oky.len())
        .min(okz.len())
        .min(od.len());
    let (xs, ys, zs) = (
        &xi.x[lo..lo + len],
        &xi.y[lo..lo + len],
        &xi.z[lo..lo + len],
    );
    let m = vw.rot;
    let [nx, ny, nz] = vw.n;
    let [vx, vy, vz] = vw.v;
    let [x0x, x0y, x0z] = vw.x0;
    for i in 0..len {
        let (a, b, c) = (xs[i], ys[i], zs[i]);
        let rx = m[0][0] * a + m[0][1] * b + m[0][2] * c;
        let ry = m[1][0] * a + m[1][1] * b + m[1][2] * c;
        let rz = m[2][0] * a + m[2][1] * b + m[2][2] * c;
        let rn = (rx * nx + ry * ny + rz * nz) * vw.shrink;
        let (p0x, p0y, p0z) = (x0x + rx - nx * rn, x0y + ry - ny * rn, x0z + rz - nz * rn);
        let dt = et - vw.t0;
        let (wx, wy, wz) = (
            ex[0] - (p0x + vx * dt),
            ex[1] - (p0y + vy * dt),
            ex[2] - (p0z + vz * dt),
        );
        let ww = wx * wx + wy * wy + wz * wz;
        let wv = wx * vx + wy * vy + wz * vz;
        let s = (wv * wv + vw.one_minus_vv * ww).sqrt();
        let u = if wv >= 0.0 {
            (wv + s) / vw.one_minus_vv
        } else {
            ww / (s - wv)
        };
        let t = et - u;
        let tt = t - vw.t0;
        let (x, y, z) = (p0x + vx * tt, p0y + vy * tt, p0z + vz * tt);
        let (dx, dy, dz) = (ex[0] - x, ex[1] - y, ex[2] - z);
        let inv = 1.0 / (dx * dx + dy * dy + dz * dz).sqrt();
        let (kx, ky, kz) = (dx * inv, dy * inv, dz * inv);
        let (px, py, pz) = (kx + nx, ky + ny, kz + nz);
        let (qx, qy, qz) = (kx - nx, ky - ny, kz - nz);
        let den = vw.em * (px * px + py * py + pz * pz) * 0.25
            + vw.ep * (qx * qx + qy * qy + qz * qz) * 0.25;
        ot[i] = t;
        oxx[i] = x;
        oxy[i] = y;
        oxz[i] = z;
        okx[i] = kx;
        oky[i] = ky;
        okz[i] = kz;
        od[i] = 1.0 / den;
    }
}

/// Newtonian accelerations, every ordered pair (`N(N-1)` interactions; the vectorisable form a GPU also uses),
/// for targets `lo..lo + ax.len()`, `G = 1`, no softening (the `j = i` term is masked out). The sums over `j` run
/// in `LANES` interleaved partial sums: the compiler may not reorder a floating-point sum itself, so a single
/// accumulator would keep the loop scalar (measured: it did, at the same speed in `f32` as in `f64`).
macro_rules! newton_kernel {
    ($name:ident, $t:ty, $lanes:expr) => {
        #[inline(never)]
        pub fn $name(
            p: &Soa<$t>,
            m: &[$t],
            lo: usize,
            ax: &mut [$t],
            ay: &mut [$t],
            az: &mut [$t],
        ) {
            const L: usize = $lanes;
            let n = m.len().min(p.x.len()).min(p.y.len()).min(p.z.len());
            let (px, py, pz, m) = (&p.x[..n], &p.y[..n], &p.z[..n], &m[..n]);
            let len = ax.len().min(ay.len()).min(az.len());
            let whole = n / L * L;
            for i in 0..len {
                let (xi, yi, zi) = (px[lo + i], py[lo + i], pz[lo + i]);
                let (mut sx, mut sy, mut sz) = ([0.0 as $t; L], [0.0 as $t; L], [0.0 as $t; L]);
                for j0 in (0..whole).step_by(L) {
                    let cx: &[$t; L] = px[j0..j0 + L].try_into().unwrap();
                    let cy: &[$t; L] = py[j0..j0 + L].try_into().unwrap();
                    let cz: &[$t; L] = pz[j0..j0 + L].try_into().unwrap();
                    let cm: &[$t; L] = m[j0..j0 + L].try_into().unwrap();
                    for l in 0..L {
                        let (dx, dy, dz) = (cx[l] - xi, cy[l] - yi, cz[l] - zi);
                        let r2 = dx * dx + dy * dy + dz * dz;
                        let inv = 1.0 / r2.sqrt();
                        let s = if r2 > 0.0 {
                            cm[l] * inv * inv * inv
                        } else {
                            0.0
                        };
                        sx[l] += dx * s;
                        sy[l] += dy * s;
                        sz[l] += dz * s;
                    }
                }
                let (mut tx, mut ty, mut tz): ($t, $t, $t) = (0.0, 0.0, 0.0);
                for j in whole..n {
                    let (dx, dy, dz) = (px[j] - xi, py[j] - yi, pz[j] - zi);
                    let r2 = dx * dx + dy * dy + dz * dz;
                    let inv = 1.0 / r2.sqrt();
                    let s = if r2 > 0.0 {
                        m[j] * inv * inv * inv
                    } else {
                        0.0
                    };
                    tx += dx * s;
                    ty += dy * s;
                    tz += dz * s;
                }
                ax[i] = sx.iter().sum::<$t>() + tx;
                ay[i] = sy.iter().sum::<$t>() + ty;
                az[i] = sz.iter().sum::<$t>() + tz;
            }
        }
    };
}
newton_kernel!(newton_soa64, f64, 8);
newton_kernel!(newton_soa32, f32, 16);

// -------------------------------------------------------------------------------------------------- prepared state

/// Inputs and output buffers for one size, built once and reused across rounds.
#[derive(Default)]
pub struct State {
    n: usize,
    stars: Vec<Vec3>,
    stars64: Soa<f64>,
    stars32: Soa<f32>,
    ab_out: Vec<SeenDirection>,
    ab64: (Soa<f64>, Vec<f64>),
    ab32: (Soa<f32>, Vec<f32>),
    verts: Vec<Vec3>,
    verts32: Soa<f32>,
    vx_out: Vec<Sight>,
    vx32: VxOut32,
    bodies: Vec<Body>,
    bpos64: Soa<f64>,
    bm64: Vec<f64>,
    bpos32: Soa<f32>,
    bm32: Vec<f32>,
    acc: Vec<Vec3>,
    acc64: Soa<f64>,
    acc32: Soa<f32>,
}
const NONE_SEEN: SeenDirection = SeenDirection {
    dir: Vec3::ZERO,
    doppler: 0.0,
};

impl State {
    /// Builds what `case` needs at size `n` (other workloads' buffers are dropped to keep memory to one case).
    pub fn prepare(&mut self, case: usize, n: usize) {
        let kind = &CASES[case].0[..2];
        if self.n == n
            && match kind {
                "ab" => self.stars.len() == n,
                "vx" => self.verts.len() == n,
                _ => self.bodies.len() == n,
            }
        {
            return;
        }
        *self = State {
            n,
            ..Default::default()
        };
        match kind {
            "ab" => {
                self.stars = stars(n);
                self.stars64 = Soa::<f64>::from(&self.stars);
                self.stars32 = Soa::<f32>::from(&self.stars);
                self.ab_out = vec![NONE_SEEN; n];
                self.ab64 = (Soa::<f64>::zeros(n), vec![0.0; n]);
                self.ab32 = (Soa::<f32>::zeros(n), vec![0.0; n]);
            }
            "vx" => {
                self.verts = offsets(n);
                self.verts32 = Soa::<f32>::from(&self.verts);
                let view = InertialView::new(&ship()).unwrap();
                self.vx_out = vec![view.seen(Vec3::ZERO, EYE); n];
                self.vx32 = VxOut32::new(n);
            }
            _ => {
                self.bodies = cluster(n, Vec3::ZERO);
                let xs: Vec<Vec3> = self.bodies.iter().map(|b| b.x).collect();
                self.bpos64 = Soa::<f64>::from(&xs);
                self.bpos32 = Soa::<f32>::from(&xs);
                self.bm64 = self.bodies.iter().map(|b| b.m).collect();
                self.bm32 = self.bodies.iter().map(|b| b.m as f32).collect();
                self.acc = vec![Vec3::ZERO; n];
                self.acc64 = Soa::<f64>::zeros(n);
                self.acc32 = Soa::<f32>::zeros(n);
            }
        }
    }

    /// One pass of `case` over the prepared size; returns a checksum.
    pub fn pass(&mut self, case: usize) -> u64 {
        let name = CASES[case].0;
        let n = self.n;
        let w = black_box(W);
        match name {
            "ab/scalar" => {
                let mut sum = 0u64;
                for &d in &self.stars {
                    sum = sum.wrapping_add(optics::aberrate(w, d).unwrap().doppler.to_bits());
                }
                sum
            }
            "ab/prepared" => {
                Aberration::new(w)
                    .unwrap()
                    .apply_many(&self.stars, &mut self.ab_out);
                self.ab_out[n / 2].doppler.to_bits()
            }
            "ab/soa64" | "ab/soa32" | "ab/soa32_mt" => {
                let phi = w.norm();
                let f = w / phi;
                if name == "ab/soa64" {
                    let (o, d) = &mut self.ab64;
                    aberrate_soa64(
                        [f.x, f.y, f.z],
                        phi.exp(),
                        (-phi).exp(),
                        (&self.stars64.x, &self.stars64.y, &self.stars64.z),
                        (&mut o.x, &mut o.y, &mut o.z),
                        d,
                    );
                    return d[n / 2].to_bits();
                }
                let f32v = [f.x as f32, f.y as f32, f.z as f32];
                let (ep, em) = (phi.exp() as f32, (-phi).exp() as f32);
                let s = &self.stars32;
                let (o, d) = &mut self.ab32;
                if name == "ab/soa32" {
                    aberrate_soa32(
                        f32v,
                        ep,
                        em,
                        (&s.x, &s.y, &s.z),
                        (&mut o.x, &mut o.y, &mut o.z),
                        d,
                    );
                } else {
                    par::chunks6(
                        n,
                        (&s.x, &s.y, &s.z),
                        (&mut o.x, &mut o.y, &mut o.z),
                        d,
                        |n3, o3, dd| aberrate_soa32(f32v, ep, em, n3, o3, dd),
                    );
                }
                d[n / 2].to_bits() as u64
            }
            "ab/prepared_mt" => {
                let ab = Aberration::new(w).unwrap();
                par::chunks_pair(&self.stars, &mut self.ab_out, |a, b| ab.apply_many(a, b));
                self.ab_out[n / 2].doppler.to_bits()
            }
            "vx/scalar" => {
                let body = ship();
                let mut sum = 0u64;
                for &x in &self.verts {
                    sum = sum.wrapping_add(body.seen(x, black_box(EYE)).unwrap().doppler.to_bits());
                }
                sum
            }
            "vx/prepared" => {
                let view = InertialView::new(&ship()).unwrap();
                view.seen_many(&self.verts, black_box(EYE), &mut self.vx_out);
                self.vx_out[n / 2].doppler.to_bits()
            }
            "vx/prepared_mt" => {
                let view = InertialView::new(&ship()).unwrap();
                par::chunks_pair(&self.verts, &mut self.vx_out, |a, b| {
                    view.seen_many(a, black_box(EYE), b)
                });
                self.vx_out[n / 2].doppler.to_bits()
            }
            "vx/soa32" | "vx/soa32_mt" => {
                let vw = View32::new(&ship());
                let o = &mut self.vx32;
                let xi = &self.verts32;
                let et = black_box(1500.0f32);
                if name == "vx/soa32" {
                    seen_soa32(
                        &vw,
                        xi,
                        et,
                        [0.0; 3],
                        0,
                        (
                            &mut o.t,
                            &mut o.x.x,
                            &mut o.x.y,
                            &mut o.x.z,
                            &mut o.k.x,
                            &mut o.k.y,
                            &mut o.k.z,
                            &mut o.doppler,
                        ),
                    );
                } else {
                    par::vertex(n, xi, &vw, et, o);
                }
                o.doppler[n / 2].to_bits() as u64
            }
            "nb/srkit" | "pn/srkit" => {
                let p = Params::newtonian(1.0, 100.0);
                let p = if name == "pn/srkit" { p.with_1pn() } else { p };
                accelerations(black_box(&p), black_box(&self.bodies), &mut self.acc);
                self.acc[0].x.to_bits()
            }
            "nb/soa64" => {
                let a = &mut self.acc64;
                newton_soa64(&self.bpos64, &self.bm64, 0, &mut a.x, &mut a.y, &mut a.z);
                a.x[0].to_bits()
            }
            "nb/soa32" => {
                let a = &mut self.acc32;
                newton_soa32(&self.bpos32, &self.bm32, 0, &mut a.x, &mut a.y, &mut a.z);
                a.x[0].to_bits() as u64
            }
            "nb/soa64_mt" => {
                par::newton64(&self.bpos64, &self.bm64, &mut self.acc64);
                self.acc64.x[0].to_bits()
            }
            "nb/simd64" => {
                let a = &mut self.acc64;
                crate::simd::newton_simd64(
                    &self.bpos64,
                    &self.bm64,
                    0,
                    &mut a.x,
                    &mut a.y,
                    &mut a.z,
                );
                a.x[0].to_bits()
            }
            "nb/simd32" => {
                let a = &mut self.acc32;
                crate::simd::newton_simd32(
                    &self.bpos32,
                    &self.bm32,
                    0,
                    &mut a.x,
                    &mut a.y,
                    &mut a.z,
                );
                a.x[0].to_bits() as u64
            }
            "nb/simd64_mt" => {
                par::simd64(&self.bpos64, &self.bm64, &mut self.acc64);
                self.acc64.x[0].to_bits()
            }
            "nb/simd32_mt" => {
                par::simd32(&self.bpos32, &self.bm32, &mut self.acc32);
                self.acc32.x[0].to_bits() as u64
            }
            "nb/exact64" => {
                // G = 1 as in "nb/srkit", so G·m is m; bit-identical to "nb/srkit" (tests/bitwise.rs)
                let a = &mut self.acc64;
                crate::simd::newton_pairs_exact64(
                    &self.bpos64,
                    &self.bm64,
                    0.0,
                    &mut a.x,
                    &mut a.y,
                    &mut a.z,
                );
                a.x[0].to_bits()
            }
            "nb/soa32_mt" => {
                par::newton32(&self.bpos32, &self.bm32, &mut self.acc32);
                self.acc32.x[0].to_bits() as u64
            }
            other => panic!("unknown case {other}"),
        }
    }

    /// Bytes held by the prepared buffers (for the memory log).
    pub fn bytes(&self) -> usize {
        let n = self.n;
        match self
            .stars
            .len()
            .max(self.verts.len())
            .max(self.bodies.len())
        {
            0 => 0,
            _ => {
                n * (core::mem::size_of::<Vec3>() * 2
                    + core::mem::size_of::<SeenDirection>().max(core::mem::size_of::<Sight>())
                    + 64)
            }
        }
    }
}

/// Threaded splits (rayon on native; on wasm the same calls run on one thread).
mod par {
    use super::*;
    #[cfg(not(target_arch = "wasm32"))]
    use rayon::prelude::*;

    #[cfg(not(target_arch = "wasm32"))]
    fn chunk(n: usize) -> usize {
        (n / (4 * rayon::current_num_threads())).max(256)
    }

    pub fn chunks_pair<A: Sync, B: Send>(a: &[A], b: &mut [B], f: impl Fn(&[A], &mut [B]) + Sync) {
        #[cfg(not(target_arch = "wasm32"))]
        {
            let c = chunk(a.len());
            a.par_chunks(c)
                .zip(b.par_chunks_mut(c))
                .for_each(|(x, y)| f(x, y));
        }
        #[cfg(target_arch = "wasm32")]
        f(a, b)
    }

    #[allow(clippy::type_complexity)]
    pub fn chunks6(
        n: usize,
        i: (&[f32], &[f32], &[f32]),
        o: (&mut [f32], &mut [f32], &mut [f32]),
        d: &mut [f32],
        f: impl Fn((&[f32], &[f32], &[f32]), (&mut [f32], &mut [f32], &mut [f32]), &mut [f32]) + Sync,
    ) {
        #[cfg(not(target_arch = "wasm32"))]
        {
            let c = chunk(n);
            i.0.par_chunks(c)
                .zip(i.1.par_chunks(c))
                .zip(i.2.par_chunks(c))
                .zip(o.0.par_chunks_mut(c))
                .zip(o.1.par_chunks_mut(c))
                .zip(o.2.par_chunks_mut(c))
                .zip(d.par_chunks_mut(c))
                .for_each(|((((((a, b), cc), x), y), z), dd)| f((a, b, cc), (x, y, z), dd));
        }
        #[cfg(target_arch = "wasm32")]
        {
            let _ = n;
            f(i, o, d)
        }
    }

    pub fn vertex(n: usize, xi: &Soa<f32>, vw: &View32, et: f32, o: &mut VxOut32) {
        #[cfg(not(target_arch = "wasm32"))]
        {
            let c = chunk(n);
            o.t.par_chunks_mut(c)
                .zip(o.x.x.par_chunks_mut(c))
                .zip(o.x.y.par_chunks_mut(c))
                .zip(o.x.z.par_chunks_mut(c))
                .zip(o.k.x.par_chunks_mut(c))
                .zip(o.k.y.par_chunks_mut(c))
                .zip(o.k.z.par_chunks_mut(c))
                .zip(o.doppler.par_chunks_mut(c))
                .enumerate()
                .for_each(|(ci, (((((((t, a), b), cc), d), e), f), g))| {
                    seen_soa32(vw, xi, et, [0.0; 3], ci * c, (t, a, b, cc, d, e, f, g))
                });
        }
        #[cfg(target_arch = "wasm32")]
        {
            let _ = n;
            seen_soa32(
                vw,
                xi,
                et,
                [0.0; 3],
                0,
                (
                    &mut o.t,
                    &mut o.x.x,
                    &mut o.x.y,
                    &mut o.x.z,
                    &mut o.k.x,
                    &mut o.k.y,
                    &mut o.k.z,
                    &mut o.doppler,
                ),
            );
        }
    }

    macro_rules! newton_par {
        ($name:ident, $kernel:ident, $t:ty) => {
            pub fn $name(p: &Soa<$t>, m: &[$t], a: &mut Soa<$t>) {
                #[cfg(not(target_arch = "wasm32"))]
                {
                    let c = (m.len() / (8 * rayon::current_num_threads())).max(16);
                    a.x.par_chunks_mut(c)
                        .zip(a.y.par_chunks_mut(c))
                        .zip(a.z.par_chunks_mut(c))
                        .enumerate()
                        .for_each(|(ci, ((x, y), z))| $kernel(p, m, ci * c, x, y, z));
                }
                #[cfg(target_arch = "wasm32")]
                $kernel(p, m, 0, &mut a.x, &mut a.y, &mut a.z)
            }
        };
    }
    newton_par!(newton64, newton_soa64, f64);
    newton_par!(newton32, newton_soa32, f32);
    use crate::simd::{newton_simd32, newton_simd64};
    newton_par!(simd64, newton_simd64, f64);
    newton_par!(simd32, newton_simd32, f32);
}

// ------------------------------------------------------------------------------------------------------- accuracy

/// Maximum and median of a list.
fn stats(mut v: Vec<f64>) -> (f64, f64) {
    v.retain(|x| x.is_finite());
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    (
        v.last().copied().unwrap_or(f64::NAN),
        v.get(v.len() / 2).copied().unwrap_or(f64::NAN),
    )
}
fn angle(a: Vec3, b: Vec3) -> f64 {
    // accurate for small angles
    2.0 * ((a - b).norm() / 2.0).asin()
}

/// Accuracy of every fast CPU path against SRKit's `f64` path, as JSON lines. Native only (uses the `f64` paths).
pub fn accuracy() -> String {
    let mut lines = Vec::new();
    // aberration: prepared vs aberrate; soa64 and soa32 vs prepared, at several rapidities
    let st = stars(100_000);
    let s64 = Soa::<f64>::from(&st);
    let s32 = Soa::<f32>::from(&st);
    for phi in [0.5f64, 5.0, 20.0, 80.0] {
        let w = W / W.norm() * phi;
        let ab = Aberration::new(w).unwrap();
        let mut out = vec![NONE_SEEN; st.len()];
        ab.apply_many(&st, &mut out);
        let f = w / phi;
        let (mut o64, mut d64) = (Soa::<f64>::zeros(st.len()), vec![0.0; st.len()]);
        aberrate_soa64(
            [f.x, f.y, f.z],
            phi.exp(),
            (-phi).exp(),
            (&s64.x, &s64.y, &s64.z),
            (&mut o64.x, &mut o64.y, &mut o64.z),
            &mut d64,
        );
        let (mut o32, mut d32) = (Soa::<f32>::zeros(st.len()), vec![0.0; st.len()]);
        aberrate_soa32(
            [f.x as f32, f.y as f32, f.z as f32],
            phi.exp() as f32,
            (-phi).exp() as f32,
            (&s32.x, &s32.y, &s32.z),
            (&mut o32.x, &mut o32.y, &mut o32.z),
            &mut d32,
        );
        let (mut a_sc, mut d_sc, mut a64, mut dd64, mut a32, mut dd32) =
            (vec![], vec![], vec![], vec![], vec![], vec![]);
        for (i, &d) in st.iter().enumerate() {
            let r = out[i];
            if let Ok(s) = optics::aberrate(w, d) {
                a_sc.push(angle(s.dir, r.dir));
                d_sc.push(((s.doppler - r.doppler) / r.doppler).abs());
            }
            a64.push(angle(Vec3::new(o64.x[i], o64.y[i], o64.z[i]), r.dir));
            dd64.push(((d64[i] - r.doppler) / r.doppler).abs());
            let v32 = Vec3::new(o32.x[i] as f64, o32.y[i] as f64, o32.z[i] as f64);
            a32.push(angle(v32 / v32.norm(), r.dir));
            dd32.push(((d32[i] as f64 - r.doppler) / r.doppler).abs());
        }
        for (path, a, d) in [
            ("aberrate (scalar)", a_sc, d_sc),
            ("soa64", a64, dd64),
            ("soa32", a32, dd32),
        ] {
            let (am, a50) = stats(a);
            let (dm, d50) = stats(d);
            lines.push(format!(
                "{{\"workload\": \"aberration\", \"phi\": {phi}, \"path\": \"{path}\", \"ref\": \"Aberration::apply_many\", \"angle_rad_max\": {am:.3e}, \"angle_rad_median\": {a50:.3e}, \"doppler_rel_max\": {dm:.3e}, \"doppler_rel_median\": {d50:.3e}}}"
            ));
        }
    }
    // vertices: prepared vs scalar; soa32 vs prepared
    let vs = offsets(100_000);
    let body = ship();
    let view = InertialView::new(&body).unwrap();
    let mut prep = vec![view.seen(Vec3::ZERO, EYE); vs.len()];
    view.seen_many(&vs, EYE, &mut prep);
    let vw = View32::new(&body);
    let v32 = Soa::<f32>::from(&vs);
    let mut o = VxOut32::new(vs.len());
    seen_soa32(
        &vw,
        &v32,
        1500.0,
        [0.0; 3],
        0,
        (
            &mut o.t,
            &mut o.x.x,
            &mut o.x.y,
            &mut o.x.z,
            &mut o.k.x,
            &mut o.k.y,
            &mut o.k.z,
            &mut o.doppler,
        ),
    );
    let (mut t_sc, mut k_sc, mut d_sc, mut t32, mut k32, mut d32) =
        (vec![], vec![], vec![], vec![], vec![], vec![]);
    for (i, &x) in vs.iter().enumerate() {
        let r = prep[i];
        let s = body.seen(x, EYE).unwrap();
        t_sc.push((s.at.t - r.at.t).abs());
        k_sc.push(angle(s.k, r.k));
        d_sc.push(((s.doppler - r.doppler) / r.doppler).abs());
        t32.push((o.t[i] as f64 - r.at.t).abs());
        k32.push(angle(
            Vec3::new(o.k.x[i] as f64, o.k.y[i] as f64, o.k.z[i] as f64),
            r.k,
        ));
        d32.push(((o.doppler[i] as f64 - r.doppler) / r.doppler).abs());
    }
    for (path, t, k, d) in [
        ("RigidBody::seen (scalar)", t_sc, k_sc, d_sc),
        ("soa32", t32, k32, d32),
    ] {
        let (tm, t50) = stats(t);
        let (km, k50) = stats(k);
        let (dm, d50) = stats(d);
        lines.push(format!(
            "{{\"workload\": \"vertex\", \"path\": \"{path}\", \"ref\": \"InertialView::seen_many\", \"emit_t_abs_max\": {tm:.3e}, \"emit_t_abs_median\": {t50:.3e}, \"k_rad_max\": {km:.3e}, \"k_rad_median\": {k50:.3e}, \"doppler_rel_max\": {dm:.3e}, \"doppler_rel_median\": {d50:.3e}, \"note\": \"observer at t = 1500, ship ~1100 away\"}}"
        ));
    }
    // n-body: soa64 / soa32 against SRKit's accelerations, 4,096 bodies about the origin and 1,000 radii out
    for (label, offset) in [("origin", 0.0), ("offset 1000 radii", 1000.0)] {
        let n = 4096;
        let radius = (n as f64).cbrt();
        let b = cluster(n, Vec3::new(offset * radius, 0.0, 0.0));
        let mut r = vec![Vec3::ZERO; n];
        accelerations(&Params::newtonian(1.0, 100.0), &b, &mut r);
        let xs: Vec<Vec3> = b.iter().map(|q| q.x).collect();
        let (p64, m64) = (
            Soa::<f64>::from(&xs),
            b.iter().map(|q| q.m).collect::<Vec<_>>(),
        );
        let (p32, m32) = (
            Soa::<f32>::from(&xs),
            b.iter().map(|q| q.m as f32).collect::<Vec<_>>(),
        );
        let mut a64 = Soa::<f64>::zeros(n);
        newton_soa64(&p64, &m64, 0, &mut a64.x, &mut a64.y, &mut a64.z);
        let mut a32 = Soa::<f32>::zeros(n);
        newton_soa32(&p32, &m32, 0, &mut a32.x, &mut a32.y, &mut a32.z);
        let mut s64 = Soa::<f64>::zeros(n);
        crate::simd::newton_simd64(&p64, &m64, 0, &mut s64.x, &mut s64.y, &mut s64.z);
        let mut s32 = Soa::<f32>::zeros(n);
        crate::simd::newton_simd32(&p32, &m32, 0, &mut s32.x, &mut s32.y, &mut s32.z);
        let rel = |i: usize, v: Vec3| (v - r[i]).norm() / r[i].norm();
        let e64 = stats(
            (0..n)
                .map(|i| rel(i, Vec3::new(a64.x[i], a64.y[i], a64.z[i])))
                .collect(),
        );
        let e32 = stats(
            (0..n)
                .map(|i| {
                    rel(
                        i,
                        Vec3::new(a32.x[i] as f64, a32.y[i] as f64, a32.z[i] as f64),
                    )
                })
                .collect(),
        );
        let es64 = stats(
            (0..n)
                .map(|i| rel(i, Vec3::new(s64.x[i], s64.y[i], s64.z[i])))
                .collect(),
        );
        let es32 = stats(
            (0..n)
                .map(|i| {
                    rel(
                        i,
                        Vec3::new(s32.x[i] as f64, s32.y[i] as f64, s32.z[i] as f64),
                    )
                })
                .collect(),
        );
        for (path, (m, med)) in [
            ("soa64", e64),
            ("soa32", e32),
            ("simd64", es64),
            ("simd32", es32),
        ] {
            lines.push(format!(
                "{{\"workload\": \"newton\", \"n\": {n}, \"where\": \"{label}\", \"path\": \"{path}\", \"ref\": \"nbody::accelerations\", \"rel_max\": {m:.3e}, \"rel_median\": {med:.3e}}}"
            ));
        }
    }
    // the 1PN correction's size against f32 rounding, for the cluster at c = 100 and for the Sun's planets
    let n = 1024;
    let b = cluster(n, Vec3::ZERO);
    let mut newt = vec![Vec3::ZERO; n];
    let mut full = vec![Vec3::ZERO; n];
    accelerations(&Params::newtonian(1.0, 100.0), &b, &mut newt);
    accelerations(&Params::newtonian(1.0, 100.0).with_1pn(), &b, &mut full);
    let (pm, p50) = stats(
        (0..n)
            .map(|i| (full[i] - newt[i]).norm() / newt[i].norm())
            .collect(),
    );
    lines.push(format!(
        "{{\"workload\": \"1pn size\", \"n\": {n}, \"note\": \"|a_1PN - a_N| / |a_N| for the cluster at c = 100 (a dense cluster: G M / (R c^2) ~ 1e-2, so the 1PN part is large here; in the solar system it is ~1e-8, below f32 rounding of 6e-8)\", \"rel_max\": {pm:.3e}, \"rel_median\": {p50:.3e}}}"
    ));
    format!("[\n  {}\n]\n", lines.join(",\n  "))
}

// --------------------------------------------------------------------------------------------- wasm entry points

static STATE: Mutex<Option<State>> = Mutex::new(None);

/// Runs `rounds` passes of `case` at size `n`, preparing inputs first (not timed by callers that time a
/// zero-round call as the baseline).
pub fn run(case: usize, n: usize, rounds: u32) -> u64 {
    let mut g = STATE.lock().unwrap();
    let st = g.get_or_insert_with(State::default);
    st.prepare(case, n);
    let mut sum = 0u64;
    for _ in 0..rounds {
        sum = sum.wrapping_add(st.pass(case));
    }
    sum
}
/// Drops every prepared buffer.
pub fn release() {
    *STATE.lock().unwrap() = None;
}

#[no_mangle]
pub extern "C" fn scale_run(case: u32, n: u32, rounds: u32) -> f64 {
    (run(case as usize, n as usize, rounds) & ((1u64 << 52) - 1)) as f64
}
#[no_mangle]
pub extern "C" fn scale_release() {
    release()
}
#[no_mangle]
pub extern "C" fn scale_count() -> u32 {
    CASES.len() as u32
}
static NAMES: std::sync::OnceLock<String> = std::sync::OnceLock::new();
fn names() -> &'static str {
    NAMES.get_or_init(|| {
        CASES
            .iter()
            .map(|(n, i)| format!("{n}:{i}"))
            .collect::<Vec<_>>()
            .join("\n")
    })
}
#[no_mangle]
pub extern "C" fn scale_names_ptr() -> *const u8 {
    names().as_ptr()
}
#[no_mangle]
pub extern "C" fn scale_names_len() -> u32 {
    names().len() as u32
}
