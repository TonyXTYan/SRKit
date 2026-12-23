//! Test vectors for round 17 (`clocks.rs`): inputs in 32-bit limbs and SRKit's own answers, for the GPU check
//! (`bench/web/clocks_gpu.mjs`), the Python check (`bench/tools/clocks_oracle.py`) and the Rust tests.
//!
//! Every set has one width (384, 512, 768 or 1,024 bits) and one resolution. Inputs aim at the places an
//! implementation in limbs could go wrong: waits of exactly the light-travel time and one tick either side
//! (from SRKit's exact `light_ticks_at`), exact light-like separations (Pythagorean quadruples), borrows that run
//! through every limb, the largest and smallest values, `i128::MIN`, waits beyond 2^192 ticks, and receivers so far
//! from a source that `receiver - source` leaves `i128`. Plus the round-15 benchmark scene, settled event by event.
//!
//! File format (little-endian `u32` words): `"SRCK"`, version 1, the number of sets; then per set: kind (0 pairs,
//! 1 scan), `L` (limbs), `f` (2 limbs), `c g` (2 limbs), `n`; for a scan the receiver's tick (`L` limbs) and grid
//! position (12 limbs); then `n` items (a pair: emission, now, dx; a scan: emission, source); then `n` codes.
use crate::arrive::Scene;
use crate::clocks::{self, Res32};
use bnum::BUint;
use srkit_core::{
    causal::{self, GridVec, Resolution},
    kinematics::Event,
    time::{Duration, Timestamp},
    Vec3,
};

pub const PAIRS: u32 = 0;
pub const SCAN: u32 = 1;

pub struct Set {
    pub kind: u32,
    pub label: String,
    /// 32-bit limbs per timestamp (2N).
    pub l: usize,
    pub res: Resolution,
    /// For a scan: the receiver's tick then its grid position.
    pub frame: Vec<u32>,
    pub items: Vec<u32>,
    pub expected: Vec<u32>,
}
impl Set {
    pub fn stride(&self) -> usize {
        if self.kind == PAIRS {
            2 * self.l + 12
        } else {
            self.l + 12
        }
    }
    /// The codes the one-at-a-time limb port gives.
    pub fn port(&self) -> Vec<u32> {
        let r = Res32::new(self.res);
        let s = self.stride();
        self.items
            .chunks(s)
            .map(|it| {
                let l = self.l;
                if self.kind == PAIRS {
                    clocks::port::pair(&it[..l], &it[l..2 * l], &it[2 * l..], r)
                } else {
                    clocks::port::scan(&it[..l], &it[l..], &self.frame[..l], &self.frame[l..], r)
                }
            })
            .collect()
    }
    /// The codes the SIMD lanes give.
    pub fn lanes(&self) -> Vec<u32> {
        match self.l {
            12 => self.lanes_l::<12>(),
            16 => self.lanes_l::<16>(),
            24 => self.lanes_l::<24>(),
            32 => self.lanes_l::<32>(),
            l => panic!("no lanes for {l} limbs"),
        }
    }
    fn lanes_l<const L: usize>(&self) -> Vec<u32> {
        use clocks::W;
        let r = Res32::new(self.res);
        let s = self.stride();
        let n = self.expected.len();
        let mut out = Vec::with_capacity(n);
        for block in self.items.chunks(s * W) {
            let mut e = [[0u32; W]; L];
            let mut t = [[0u32; W]; L];
            let mut d = [[0u32; W]; 12];
            for (w, it) in block.chunks(s).enumerate() {
                for i in 0..L {
                    e[i][w] = it[i];
                }
                let rest = if self.kind == PAIRS {
                    for i in 0..L {
                        t[i][w] = it[L + i];
                    }
                    &it[2 * L..]
                } else {
                    &it[L..]
                };
                for i in 0..12 {
                    d[i][w] = rest[i];
                }
            }
            let codes = if self.kind == PAIRS {
                clocks::lanes::pairs(&e, &t, &d, r)
            } else {
                let tt: [u32; L] = self.frame[..L].try_into().unwrap();
                let rx: [u32; 12] = self.frame[L..].try_into().unwrap();
                clocks::lanes::scan(&e, &d, &tt, &rx, r)
            };
            out.extend_from_slice(&codes[..block.len() / s]);
        }
        out
    }
}

pub struct Rng(u64);
impl Rng {
    pub fn new(seed: u64) -> Self {
        Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1)
    }
    pub fn next_u64(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    pub fn below(&mut self, n: u64) -> u64 {
        self.next_u64() % n
    }
    /// A uniform number of `bits` bits or fewer (the top one set when bits > 0).
    pub fn bits<const N: usize>(&mut self, bits: u32) -> BUint<N> {
        let mut d = [0u64; N];
        for x in &mut d {
            *x = self.next_u64();
        }
        let v = BUint::<N>::from_digits(d);
        if bits == 0 {
            return BUint::ZERO;
        }
        let v = if bits >= 64 * N as u32 { v } else { v & ((BUint::<N>::ONE << bits) - BUint::ONE) };
        v | (BUint::<N>::ONE << (bits - 1))
    }
    /// A number of up to `max_bits` bits, its size uniform.
    pub fn upto<const N: usize>(&mut self, max_bits: u32) -> BUint<N> {
        let b = self.below(u64::from(max_bits) + 1) as u32;
        self.bits::<N>(b)
    }
    fn i128_bits(&mut self, bits: u32) -> i128 {
        let mag: u128 = if bits == 0 {
            0
        } else {
            let v = (u128::from(self.next_u64()) << 64) | u128::from(self.next_u64());
            let v = if bits >= 128 { v } else { v & ((1u128 << bits) - 1) };
            v | (1u128 << (bits - 1))
        };
        // magnitudes up to 2^127: i128::MIN is the one negative value with no positive twin
        let mag = mag.min(1u128 << 127);
        if self.next_u64() & 1 == 1 {
            (mag as i128).wrapping_neg()
        } else if mag == 1u128 << 127 {
            i128::MAX
        } else {
            mag as i128
        }
    }
    /// A displacement with each axis of random size, sometimes one of the extremes.
    pub fn grid(&mut self, max_bits: u32) -> GridVec {
        let axis = |r: &mut Rng| match r.below(12) {
            0 => 0,
            1 => i128::MIN,
            2 => i128::MAX,
            3 => -1,
            _ => {
                let b = r.below(u64::from(max_bits) + 1) as u32;
                r.i128_bits(b)
            }
        };
        GridVec::new(axis(self), axis(self), axis(self))
    }
}

/// The resolutions every width is checked at: the three named ones, the finest and coarsest allowed, and slow light.
pub fn resolutions() -> Vec<(&'static str, Resolution)> {
    vec![
        ("ms/m", Resolution::MILLISECOND_METRE),
        ("us/m", Resolution::MICROSECOND_METRE),
        ("ns/mm", Resolution::NANOSECOND_MILLIMETRE),
        ("ps/um", Resolution::new(1_000_000_000_000, 1_000_000).unwrap()),
        ("s/m c=1", Resolution::new(1, 1).unwrap().with_c(1).unwrap()),
        ("ps/um c=1", Resolution::new(1_000_000_000_000, 1_000_000).unwrap().with_c(1).unwrap()),
        ("7/13 c=299792457", Resolution::new(7, 13).unwrap().with_c(299_792_457).unwrap()),
    ]
}

fn ts<const N: usize>(v: BUint<N>) -> Timestamp<N> {
    Timestamp::from_raw_ticks(v)
}

/// The light-travel time over `dx` in ticks, if it fits.
fn travel<const N: usize>(res: Resolution, dx: GridVec) -> Option<BUint<N>> {
    causal::light_ticks_at::<N>(res, dx).ok().map(|d| d.magnitude_millis())
}

/// Pairs (emission, now, dx) at one width and resolution, about `count` of them.
pub fn pairs<const N: usize>(label: &str, res: Resolution, rng: &mut Rng, count: usize) -> Set {
    let l = 2 * N;
    let mut set = Set { kind: PAIRS, label: format!("pairs {} bits {label}", 64 * N), l, res, frame: vec![], items: vec![], expected: vec![] };
    let max = BUint::<N>::MAX;
    let push = |set: &mut Set, e: BUint<N>, t: BUint<N>, dx: GridVec| {
        let (e, t) = (ts(e), ts(t));
        set.items.extend(clocks::limbs(e));
        set.items.extend(clocks::limbs(t));
        set.items.extend(clocks::grid_limbs(dx));
        set.expected.push(clocks::reference(res, e, t, dx));
    };
    // an emission with room for `dt` after it: random size, else pushed down from the top
    let start = |rng: &mut Rng, dt: BUint<N>| {
        let e = rng.upto::<N>(64 * N as u32);
        if e.checked_add(dt).is_some() { e } else { max - dt }
    };
    let deltas = |n: BUint<N>| {
        let mut v = vec![n];
        if let Some(m) = n.checked_sub(BUint::ONE) {
            v.push(m);
        }
        if let Some(p) = n.checked_add(BUint::ONE) {
            v.push(p);
        }
        v
    };
    let quarter = count / 4;
    // 1. a wait of the light-travel time and a tick either side, both ways round
    while set.expected.len() < quarter {
        let dx = rng.grid(127);
        let Some(n) = travel::<N>(res, dx) else { continue };
        for dt in deltas(n) {
            let e = start(rng, dt);
            push(&mut set, e, e + dt, dx);
            push(&mut set, e + dt, e, dx);
        }
    }
    // 2. exactly light-like: dx = k (a, b, c) c g m with a^2 + b^2 + c^2 = q^2, waits of q f m
    let quads: [([i128; 3], u64); 5] = [([1, 0, 0], 1), ([3, 4, 0], 5), ([2, 3, 6], 7), ([1, 4, 8], 9), ([12, 16, 15], 25)];
    let (fv, sv) = (res.ticks_per_second(), res.c_metres_per_second() * res.grid_per_metre());
    for _ in 0..quarter / 6 {
        let ([a, b, c], q) = quads[rng.below(5) as usize];
        let m = rng.upto::<1>(59).digits()[0].max(1);
        let unit = i128::from(sv) * i128::from(m);
        let sign = |r: &mut Rng| if r.next_u64() & 1 == 1 { -1 } else { 1 };
        let dx = GridVec::new(a * unit * sign(rng), b * unit * sign(rng), c * unit * sign(rng));
        let dt = BUint::<N>::from(q as u128 * fv as u128 * m as u128);
        for d in deltas(dt) {
            let e = start(rng, d);
            push(&mut set, e, e + d, dx);
        }
    }
    // 3. borrows through every limb: emission at 2^(32k) - 1 and just below 2^(32k), waits around the travel time
    for k in 0..=l {
        for _ in 0..4 {
            let dx = rng.grid(48);
            let Some(n) = travel::<N>(res, dx) else { continue };
            let top = if k == l { max } else { (BUint::<N>::ONE << (32 * k as u32)) - BUint::ONE };
            for dt in deltas(n) {
                if let Some(t) = top.checked_add(dt) {
                    push(&mut set, top, t, dx); // emission all ones in the low k limbs: now carries over
                }
                let next = top.checked_add(BUint::ONE).unwrap_or(max);
                if let Some(e) = next.checked_sub(dt) {
                    push(&mut set, e, next, dx); // now at 2^(32k): the difference borrows through k limbs
                }
            }
        }
    }
    // 4. the extremes
    let specials = [BUint::<N>::ZERO, BUint::ONE, max, max - BUint::ONE, BUint::ONE << 191u32, (BUint::ONE << 192u32) - BUint::ONE, BUint::ONE << 192u32];
    let axes = [0i128, 1, -1, i128::MAX, i128::MIN, i128::MIN + 1];
    for &e in &specials {
        for &t in &specials {
            for _ in 0..3 {
                let p = |r: &mut Rng| axes[r.below(axes.len() as u64) as usize];
                let dx = GridVec::new(p(rng), p(rng), p(rng));
                push(&mut set, e, t, dx);
            }
        }
    }
    // 5. anything: random sizes everywhere, waits up to the full width
    while set.expected.len() < count {
        let dx = rng.grid(127);
        let e = rng.upto::<N>(64 * N as u32);
        let t = rng.upto::<N>(64 * N as u32);
        push(&mut set, e, t, dx);
    }
    set
}

/// A receiver and stored events around it, with waits around each event's travel time to the receiver, and
/// sources so far away that `receiver - source` overflows.
pub fn scan<const N: usize>(label: &str, res: Resolution, rng: &mut Rng, rx: GridVec, count: usize) -> Set {
    let l = 2 * N;
    let now = rng.upto::<N>(64 * N as u32);
    let t = ts(now);
    let mut frame = clocks::limbs(t);
    frame.extend(clocks::grid_limbs(rx));
    let mut set = Set { kind: SCAN, label: format!("scan {} bits {label}", 64 * N), l, res, frame, items: vec![], expected: vec![] };
    while set.expected.len() < count {
        let src = if rng.below(4) == 0 { rng.grid(127) } else { GridVec::new(rx.x.saturating_sub(rng.i128_bits(60)), rx.y.saturating_sub(rng.i128_bits(60)), rx.z.saturating_sub(rng.i128_bits(60))) };
        let e = match src.to(rx).ok().and_then(|dx| travel::<N>(res, dx)) {
            Some(n) => {
                // a wait of the travel time or a tick either side
                let d = n.checked_add(BUint::from(rng.below(3) as u32)).unwrap_or(n);
                let d = d.checked_sub(BUint::ONE).unwrap_or(BUint::ZERO);
                now.checked_sub(d).unwrap_or(BUint::ZERO)
            }
            None => rng.upto::<N>(64 * N as u32),
        };
        let e = ts(e);
        set.items.extend(clocks::limbs(e));
        set.items.extend(clocks::grid_limbs(src));
        set.expected.push(clocks::reference_scan(res, e, src, t, rx));
    }
    set
}

/// The round-15 scene (events around a seat, an epoch of 10^40 ms) as scans at the start of several frames,
/// at 384 bits (the scene's own width) or padded to `N` limbs. Returns the sets and, per set, how many events'
/// "arrived by this tick" differs from SRKit's settled `arrival_tick <= tick` (0 for a seat at rest).
pub fn scene<const N: usize>(n: usize, beta: f64, frames: &[f64]) -> (Vec<Set>, Vec<usize>) {
    let s = Scene::new(n, 7, 50.0, 0.05, beta, 120.0);
    let fr = &s.frame;
    let pad = |t: Timestamp<6>| -> Timestamp<N> {
        let mut l = clocks::limbs(t);
        l.resize(2 * N, 0);
        clocks::from_limbs(&l)
    };
    // Each event as a store of whole ticks would hold it: moved down to a tick, on the grid. (`arrival_tick` itself
    // also takes events between ticks; the scans here compare whole ticks, so it is asked about the stored event.)
    let mut stored = Vec::with_capacity(n);
    let mut settled = Vec::with_capacity(n);
    for e in &s.ev {
        let ev = Event::new(e[0], Vec3::new(e[1], e[2], e[3]));
        let up = fr.tick_at(ev.t).unwrap();
        let emission = if fr.time_at(up).unwrap() > ev.t { up.checked_sub(Duration::from_unsigned_millis(1)).unwrap() } else { up };
        stored.push((emission, fr.grid(ev.x).unwrap()));
        let held = Event::new(fr.time_at(emission).unwrap(), ev.x);
        settled.push(srkit_log::exact::arrival_tick(fr, held, &s.seat.view(), 8).ok());
    }
    let mut sets = vec![];
    let mut disagree = vec![];
    for &f in frames {
        for back in [0u64, 1] {
            if (s.bound(f) as u64) < back {
                continue;
            }
            let tick = fr.epoch.checked_add(Duration::from_unsigned_millis(s.bound(f) as u64 - back)).unwrap();
            let rx = fr.grid(s.seat.view().at(fr.time_at(tick).unwrap()).x).unwrap();
            let t = pad(tick);
            let mut frame = clocks::limbs(t);
            frame.extend(clocks::grid_limbs(rx));
            let mut set = Set {
                kind: SCAN,
                label: format!("scene {} bits beta {beta} frame {f} tick -{back}", 64 * N),
                l: 2 * N,
                res: Resolution::MILLISECOND_METRE,
                frame,
                items: vec![],
                expected: vec![],
            };
            let mut differ = 0;
            for ((emission, src), arr) in stored.iter().zip(&settled) {
                let e = pad(*emission);
                set.items.extend(clocks::limbs(e));
                set.items.extend(clocks::grid_limbs(*src));
                let code = clocks::reference_scan(Resolution::MILLISECOND_METRE, e, *src, t, rx);
                let by_settle = arr.is_some_and(|a| a <= tick);
                differ += usize::from((code & clocks::ARRIVED != 0) != by_settle);
                set.expected.push(code);
            }
            sets.push(set);
            disagree.push(differ);
        }
    }
    (sets, disagree)
}

/// Every set: pairs and scans at each width and resolution, and the scene at 384 and 1,024 bits.
/// `scale` multiplies the item counts (1 in CI's vector file, smaller for the unit test).
pub fn all(scale: usize) -> (Vec<Set>, Vec<(String, usize)>) {
    let mut rng = Rng::new(17);
    let mut sets = vec![];
    for (label, res) in resolutions() {
        sets.push(pairs::<6>(label, res, &mut rng, 400 * scale));
        sets.push(pairs::<8>(label, res, &mut rng, 400 * scale));
        sets.push(pairs::<12>(label, res, &mut rng, 400 * scale));
        sets.push(pairs::<16>(label, res, &mut rng, 400 * scale));
        let rxs = [rng.grid(100), GridVec::new(i128::MAX, 0, -5), GridVec::new(i128::MIN, i128::MIN, 1)];
        for rx in rxs {
            sets.push(scan::<6>(label, res, &mut rng, rx, 100 * scale));
            sets.push(scan::<16>(label, res, &mut rng, rx, 100 * scale));
        }
    }
    let mut notes = vec![];
    let frames = [0.0, 1.0, 17.0, 200.0, 359.0];
    for beta in [0.0, 0.6] {
        for (k, (s, d)) in [scene::<6>(2000 * scale, beta, &frames), scene::<16>(2000 * scale, beta, &frames[..2])].into_iter().enumerate() {
            for (set, dd) in s.into_iter().zip(d) {
                if k == 0 {
                    notes.push((set.label.clone(), dd));
                }
                sets.push(set);
            }
        }
    }
    (sets, notes)
}

/// The vector file's words.
pub fn encode(sets: &[Set]) -> Vec<u32> {
    let mut w = vec![u32::from_le_bytes(*b"SRCK"), 1, sets.len() as u32];
    for s in sets {
        let r = Res32::new(s.res);
        w.extend([s.kind, s.l as u32, r.f[0], r.f[1], r.speed[0], r.speed[1], s.expected.len() as u32]);
        w.extend(&s.frame);
        w.extend(&s.items);
        w.extend(&s.expected);
    }
    w
}
