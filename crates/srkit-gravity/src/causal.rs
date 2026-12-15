//! Gravity that respects the speed of light: each body is pulled by the other bodies' fields as they were
//! when the field left them, so a change in one body's motion reaches the others at `c`.
//!
//! This is still a gravity patch on special relativity, not general relativity: flat spacetime, Newtonian
//! (or 1PN) forces, with a propagation delay added. Nothing here curves spacetime.
//!
//! ## Why not pull toward the retarded position
//!
//! The obvious rule, "pull toward where the source was when the field left it" ([`Propagation::Retarded`]),
//! does not give stable orbits. In a circular binary of equal masses at separation `r`, each body moves at
//! `v = ω r/2`, and the field from B left it a time `r/c` ago, when B was an angle `ω r/c` behind its present
//! place. Seen from A, the pull tilts forward along A's motion by `v/c`, so it does work `F v²/c` on each body.
//! Over a period `π r/v` the two gain `2π F r v/c`, while the binding energy is `F r/2`:
//!
//! ```text
//! ΔE / |E| = 4π v/c   per orbit.
//! ```
//!
//! At `c = 20`, `v = 0.5` that is 0.31: the binary unbinds in a few orbits. Laplace (1805) used the same
//! argument on the Moon to bound the speed of gravity at millions of times `c`.
//!
//! ## What general relativity does, and what this module does
//!
//! In general relativity the field of a smoothly moving source points not at its retarded position but, to
//! high accuracy, at the position *extrapolated* from its retarded position, velocity and acceleration: the
//! aberration cancels, and the remaining non-conservative force is radiation reaction at order `(v/c)⁵`,
//! which shrinks orbits (S. Carlip, *Aberration and the speed of gravity*, Phys. Lett. A 267, 81 (2000)).
//! [`Propagation::Extrapolated`] uses that rule: from the source's retarded state (position, velocity and
//! acceleration, read from its recorded track, and the jerk, averaged over the delay before the retarded time)
//! it extrapolates a cubic to the present and pulls toward that point, with the source's mass at the retarded
//! time. Everything it reads is at or before the retarded time, so nothing travels faster than `c`.
//!
//! * For a source that keeps its motion, the cubic is the true present position to `O((ω r/c)⁴)`, so smooth
//!   orbits are the instantaneous ones up to terms beyond 1PN. With the 1PN terms on, the result keeps its
//!   1PN accuracy. The leftover non-conservative force is of order `(v/c)⁵`; unlike radiation reaction it is
//!   not a law of nature. Measured on a circular equal-mass pair: it shrinks the orbit by `29 (v/c)⁵` of the
//!   binding energy per orbit (`9e-6` at `v/c = 0.05`), 22 times less than general relativity's radiation
//!   reaction would. When the delay is only a few steps the residual is set by the step instead (about
//!   `1e-6` per orbit at 100 to 800 steps per orbit).
//! * A change of motion (a kick, a change of mass, a new body) enters the source's track at the moment it
//!   happens, and reaches a body at distance `r` only after `r/c`.
//! * The extrapolation is a Taylor series, good while the delay `Δ = r/c` is short against the time over which
//!   the source's acceleration turns, `τ = |a|/|j|` (about `1/ω` on an orbit). Far beyond that (a body that
//!   is many of the source's own orbits away in light time, the far zone) the series means nothing, so the
//!   delay used in the series is capped smoothly near `τ`: `Δ_eff = Δ / (1 + (Δ/τ)⁸)^{1/8}`. In the near zone
//!   this changes the result at order `(Δ/τ)⁹`; in the far zone each member of a tight binary is pulled from
//!   about where it was, which is within the binary's size of its centre of mass. A hierarchical system whose
//!   outer orbit is itself fast against `c` is beyond what this rule gets right.
//!
//! ## What is approximate
//!
//! * Only the Newtonian part is delayed. The 1PN (EIH) correction stays instantaneous: it is `v²/c²` smaller,
//!   and delaying it changes things only at 2PN.
//! * Momentum and energy of the bodies alone are not conserved: a delayed field carries momentum the bodies
//!   do not. [`crate::System::energy`] is still the instantaneous energy, a diagnostic.
//! * The integrator stays explicit (kick, drift, kick), but the force now depends on the past, so the step is
//!   no longer exactly symplectic or time reversible.
//! * A source whose retarded time falls within a few steps of the present (nearer than a few times `c` times
//!   the step) is joined to its present position, so news can arrive up to a few steps early over such short
//!   distances. In the limit `c → ∞` this makes the extrapolated mode exactly the instantaneous one. Beyond
//!   that, a kick reaches another body exactly when its light does (tested to the step).
//! * The latest root of the light-cone equation is found by bisection over the track, then a safeguarded
//!   Newton step in one interval, which assumes the source moved slower than `c` relative to the receiver.
//!   Newtonian forces can push a body past `c`; then one of the valid roots is used, not necessarily the
//!   latest.
//! * Use [`crate::Scheme::Yoshida4`]. Leapfrog converges to the same orbits, but only as `h²`.
//! * At the start, the bodies present before the first step have fields that already fill space: until the
//!   light from the start reaches a body, it feels the instantaneous field. A body added later is felt by no
//!   one until its light arrives.

use crate::nbody::{Body, Params};
use alloc::vec::Vec;
use srkit_core::math::sqrt;
use srkit_core::Vec3;

/// How the Newtonian field travels from one body to another.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Propagation {
    /// Instantaneously, in the global frame (Newtonian gravity). The default.
    Instant,
    /// At `c`, toward the source's retarded position. Unstable for bound orbits (energy grows by `4π v/c`
    /// per orbit); here to show why, not for use.
    Retarded,
    /// At `c`, toward the source's position extrapolated from its retarded state (the rule general relativity
    /// gives for smoothly moving sources). Changes of motion travel at `c`; smooth orbits stay bound.
    Extrapolated,
}

/// One recorded state of a body.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Sample {
    t: f64,
    m: f64,
    x: Vec3,
    v: Vec3,
    a: Vec3,
}

/// A body's recorded states, oldest first. Two samples may share a time: the state before and after an edit.
#[derive(Clone, Debug)]
pub(crate) struct Track {
    /// When the body appeared: `-∞` for bodies present before the first step, whose fields already fill space.
    born: f64,
    samples: Vec<Sample>,
}

/// The tracks of all bodies, kept by [`crate::System`] when propagation is not instantaneous.
#[derive(Clone, Debug, Default)]
pub(crate) struct Trail {
    tracks: Vec<Track>,
    started: bool,
}

/// Where and how heavy the source looks to the receiver.
enum Source {
    /// Use the source's present state.
    Present,
    /// The field has not reached the receiver yet.
    Absent,
    /// The (extrapolated) position and the mass.
    At(Vec3, f64),
}

impl Trail {
    /// Bring the tracks in line with `bodies` at time `t`: start tracks for new bodies and record edits.
    /// Returns the indices of bodies that need a sample at `t` (with their acceleration).
    pub(crate) fn sync(&mut self, bodies: &[Body], t: f64, need: &mut Vec<usize>) {
        need.clear();
        if bodies.len() < self.tracks.len() {
            // Bodies were removed from the vector: indices no longer match, so start over.
            self.tracks.clear();
            self.started = false;
        }
        for (i, b) in bodies.iter().enumerate() {
            match self.tracks.get(i) {
                None => {
                    let born = if self.started { t } else { f64::NEG_INFINITY };
                    self.tracks.push(Track {
                        born,
                        samples: Vec::new(),
                    });
                    need.push(i);
                }
                Some(track) => match track.samples.last() {
                    None => need.push(i),
                    Some(s) => {
                        let same = s.m.to_bits() == b.m.to_bits()
                            && s.x == b.x
                            && s.v == b.v
                            && s.t.to_bits() == t.to_bits();
                        if !same {
                            need.push(i);
                        }
                    }
                },
            }
        }
        self.started = true;
    }

    /// Append the state of body `i` at `t`.
    pub(crate) fn push(&mut self, i: usize, t: f64, b: &Body, a: Vec3) {
        self.tracks[i].samples.push(Sample {
            t,
            m: b.m,
            x: b.x,
            v: b.v,
            a,
        });
    }

    /// Drop samples no receiver can need again: older than four light times across the system, plus `margin`.
    /// Keeps the newest sample at or before the cut. (A receiver reads back one delay to the retarded time and
    /// up to one more for the jerk window; the delay can exceed the present light time when bodies approach,
    /// so the cut leaves room for that. If it ever bit, the window would only be shortened.)
    pub(crate) fn prune(&mut self, bodies: &[Body], t: f64, c: f64, margin: f64) {
        for (j, track) in self.tracks.iter_mut().enumerate() {
            let Some(xj) = bodies.get(j).map(|b| b.x) else {
                continue;
            };
            let reach = bodies
                .iter()
                .map(|b| (b.x - xj).norm())
                .fold(0.0f64, f64::max);
            let cut = t - 4.0 * reach / c - margin;
            let keep = track.samples.partition_point(|s| s.t < cut);
            if keep > 1 {
                track.samples.drain(..keep - 1);
            }
        }
    }
}

/// The quintic that matches position, velocity and acceleration at both ends of `[s0.t, s1.t]`, in powers of
/// `τ = t − s0.t`.
struct Quintic([Vec3; 6]);

impl Quintic {
    fn new(s0: &Sample, s1: &Sample) -> Self {
        let h = s1.t - s0.t;
        let dx = s1.x - (s0.x + s0.v * h + s0.a * (0.5 * h * h));
        let dv = (s1.v - (s0.v + s0.a * h)) * h;
        let da = (s1.a - s0.a) * (h * h);
        let (h3, h4, h5) = (h * h * h, h * h * h * h, h * h * h * h * h);
        Self([
            s0.x,
            s0.v,
            s0.a * 0.5,
            (dx * 20.0 - dv * 8.0 + da) / (2.0 * h3),
            (dx * -30.0 + dv * 14.0 - da * 2.0) / (2.0 * h4),
            (dx * 12.0 - dv * 6.0 + da) / (2.0 * h5),
        ])
    }
    /// Position, velocity, acceleration and jerk at `τ`.
    fn eval(&self, tau: f64) -> [Vec3; 4] {
        let c = &self.0;
        let x = c[0] + (c[1] + (c[2] + (c[3] + (c[4] + c[5] * tau) * tau) * tau) * tau) * tau;
        let v = c[1]
            + (c[2] * 2.0 + (c[3] * 3.0 + (c[4] * 4.0 + c[5] * (5.0 * tau)) * tau) * tau) * tau;
        let a = c[2] * 2.0 + (c[3] * 6.0 + (c[4] * 12.0 + c[5] * (20.0 * tau)) * tau) * tau;
        let j = c[3] * 6.0 + (c[4] * 24.0 + c[5] * (60.0 * tau)) * tau;
        [x, v, a, j]
    }
}

/// The delay used in the extrapolation: `Δ` while it is short against `τ = |a|/|j|`, levelling off near `τ`.
fn cap(delay: f64, an: f64, jn: f64) -> f64 {
    if jn > 0.0 && an > 0.0 {
        let k = delay * jn / an;
        let k4 = (k * k) * (k * k);
        delay / sqrt(sqrt(sqrt(1.0 + k4 * k4)))
    } else if jn > 0.0 {
        0.0
    } else {
        delay
    }
}

/// The recorded acceleration at `t`: the quadratic through two samples around `t` and the one before (two across a break or
/// at the end of the track), held flat outside the track.
///
/// Accelerations are smooth functions of the positions, so a polynomial through them alone is accurate to the
/// integrator's order. (The quintic through position, velocity and acceleration is not, for a low-order
/// integrator: its samples disagree with each other at `O(h²)`, which the quintic turns into an `O(h)` error in
/// the acceleration between samples.)
fn accel_at(s: &[Sample], t: f64) -> Vec3 {
    let k = s.partition_point(|q| q.t <= t);
    if k == 0 {
        return s[0].a;
    }
    if k >= s.len() {
        return s[s.len() - 1].a;
    }
    let (s0, s1) = (&s[k - 1], &s[k]);
    // Prefer the earlier neighbour, so that nothing later than the next sample is used.
    let third = if k >= 2 && s[k - 2].t < s0.t {
        Some(&s[k - 2])
    } else if k + 1 < s.len() && s[k + 1].t > s1.t {
        Some(&s[k + 1])
    } else {
        None
    };
    match third {
        None => s0.a + (s1.a - s0.a) * ((t - s0.t) / (s1.t - s0.t)),
        Some(s2) => {
            let l0 = (t - s1.t) * (t - s2.t) / ((s0.t - s1.t) * (s0.t - s2.t));
            let l1 = (t - s0.t) * (t - s2.t) / ((s1.t - s0.t) * (s1.t - s2.t));
            let l2 = (t - s0.t) * (t - s1.t) / ((s2.t - s0.t) * (s2.t - s1.t));
            s0.a * l0 + s1.a * l1 + s2.a * l2
        }
    }
}

/// The recorded velocity at `t` in `[s0.t, s1.t]`: the cubic through the velocities with the accelerations as
/// slopes, accurate to the integrator's order for the same reason as [`accel_at`].
fn velocity_between(s0: &Sample, s1: &Sample, t: f64) -> Vec3 {
    let h = s1.t - s0.t;
    let u = (t - s0.t) / h;
    let (u2, u3) = (u * u, u * u * u);
    s0.v * (2.0 * u3 - 3.0 * u2 + 1.0)
        + s0.a * (h * (u3 - 2.0 * u2 + u))
        + s1.v * (3.0 * u2 - 2.0 * u3)
        + s1.a * (h * (u3 - u2))
}

/// How a body's field looks at event `(t, xr)`, given its track and its position `xnow` at `t`.
fn source(track: &Track, t: f64, xr: Vec3, xnow: Vec3, c: f64, mode: Propagation) -> Source {
    let s = &track.samples;
    let f = |k: usize| c * (t - s[k].t) - (xr - s[k].x).norm();
    if s.is_empty() {
        return Source::Present;
    }
    // Largest k with f(k) >= 0 (f falls along the track while the source is slower than light).
    if f(0) < 0.0 {
        // The field left before the recorded track.
        if track.born.is_finite() && s[0].t == track.born {
            return Source::Absent;
        }
        return Source::Present;
    }
    let (mut lo, mut hi) = (0usize, s.len());
    while hi - lo > 1 {
        let mid = (lo + hi) / 2;
        if f(mid) >= 0.0 {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    let s0 = &s[lo];
    let d0 = t - s0.t;
    // The jerk comes from the recorded accelerations, not from the quintic: positions from a low-order
    // integrator carry an O(h³) local error that the quintic's cubic coefficient turns into an O(1) error in
    // the jerk, while accelerations are smooth functions of the positions.
    let slope = |k0: usize, k1: usize| {
        let h = s[k1].t - s[k0].t;
        if h > 0.0 {
            (s[k1].a - s[k0].a) / h
        } else {
            Vec3::ZERO
        }
    };
    let (q, h, jerk_short) = if lo + 1 == s.len() {
        // The retarded time is inside the step being taken, after the last sample. Join the last sample to
        // the present position with the cubic that keeps the sample's position, velocity and acceleration.
        if !(d0 > 0.0) {
            return Source::Present;
        }
        let miss = xnow - (s0.x + s0.v * d0 + s0.a * (0.5 * d0 * d0));
        let k = miss / (d0 * d0 * d0);
        let j = if lo >= 1 {
            slope(lo - 1, lo)
        } else {
            Vec3::ZERO
        };
        (
            Quintic([s0.x, s0.v, s0.a * 0.5, k, Vec3::ZERO, Vec3::ZERO]),
            d0,
            j,
        )
    } else {
        let s1 = &s[lo + 1];
        (Quintic::new(s0, s1), s1.t - s0.t, slope(lo, lo + 1))
    };
    let g = |tau: f64| {
        let [x, v, _, _] = q.eval(tau);
        let d = xr - x;
        let r = d.norm();
        (
            c * (d0 - tau) - r,
            -c + if r > 0.0 { d.dot(v) / r } else { 0.0 },
        )
    };
    // Safeguarded Newton on [0, h], g(0) >= 0 > g(h).
    let (mut a, mut b) = (0.0f64, h);
    let (ga, gb) = (g(0.0).0, g(h).0);
    let mut tau = if ga - gb > 0.0 {
        h * ga / (ga - gb)
    } else {
        0.5 * h
    };
    for _ in 0..60 {
        let (gv, dg) = g(tau);
        if gv >= 0.0 {
            a = tau;
        } else {
            b = tau;
        }
        if gv == 0.0 || b - a <= 4.0 * f64::EPSILON * h {
            break;
        }
        let next = tau - gv / dg;
        let step = if dg < 0.0 && next > a && next < b {
            next
        } else {
            0.5 * (a + b)
        };
        if step == tau {
            break;
        }
        tau = step;
    }
    let [x, vq, aq, _] = q.eval(tau);
    let (v, acc) = if lo + 1 < s.len() {
        (
            velocity_between(s0, &s[lo + 1], s0.t + tau),
            accel_at(s, s0.t + tau),
        )
    } else {
        (vq, aq)
    };
    let p = match mode {
        Propagation::Retarded => x,
        _ => {
            let delay = d0 - tau;
            let t_ret = s0.t + tau;
            // First guess of the cap from the local jerk; then the jerk over a window as long as the delay
            // used, reaching back from the retarded time only (so nothing after it leaks in). A window of the
            // delay's length keeps the loop stable: noise in a body's acceleration reaches the other body's
            // position through `Δ³/6 · j`, and a difference over `Δ` amplifies it by `1/Δ`, so each round
            // trip scales noise by about `(ω Δ)²/3 < 1`. A one-step difference (`1/h`) would amplify it
            // without bound as the step shrinks.
            let an = acc.norm();
            let first = cap(delay, an, jerk_short.norm());
            let jerk = if first > h && lo + 1 < s.len() {
                let from = (t_ret - first).max(s[0].t);
                if t_ret > from {
                    (acc - accel_at(s, from)) / (t_ret - from)
                } else {
                    jerk_short
                }
            } else {
                jerk_short
            };
            let eff = cap(delay, an, jerk.norm());
            x + v * eff + acc * (0.5 * eff * eff) + jerk * (eff * eff * eff / 6.0)
        }
    };
    // Inside a composition step (Yoshida's middle substep runs backwards) the integrator's present positions
    // are not on the recorded trajectory. When the delay is a step or two, the force must still match the
    // instantaneous force the integrator's order conditions expect, so the delay is applied as a displacement
    // from the present position: the delayed point minus the track's own position at `t`. That displacement
    // carries the present state, so it is faded out over delays of two to four sample spacings; beyond that
    // the force is a smooth function of time from the past alone, which the composition integrates at full
    // order with the substep times it is given.
    let last = s.len() - 1;
    if t < s[last].t && last >= 1 {
        let spacing = s[last].t - s[last - 1].t;
        let delay = d0 - tau;
        let w = if spacing > 0.0 {
            (2.0 - 0.5 * delay / spacing).clamp(0.0, 1.0)
        } else {
            0.0
        };
        if w > 0.0 {
            let k = s.partition_point(|q| q.t <= t);
            if k >= 1 && k <= last {
                let here = Quintic::new(&s[k - 1], &s[k]).eval(t - s[k - 1].t)[0];
                return Source::At(p + (xnow - here) * w, s0.m);
            }
        }
    }
    Source::At(p, s0.m)
}

/// The Newtonian accelerations at time `t` with the field delayed per `params.propagation`.
pub(crate) fn delayed_newtonian(
    params: &Params,
    bodies: &[Body],
    t: f64,
    trail: &Trail,
    out: &mut [Vec3],
) {
    let eps2 = params.softening * params.softening;
    for (i, (acc, bi)) in out.iter_mut().zip(bodies).enumerate() {
        let mut sum = Vec3::ZERO;
        for (j, bj) in bodies.iter().enumerate() {
            if j == i {
                continue;
            }
            let (p, m) = match trail.tracks.get(j) {
                None => (bj.x, bj.m),
                Some(track) => match source(track, t, bi.x, bj.x, params.c, params.propagation) {
                    Source::Present => (bj.x, bj.m),
                    Source::Absent => continue,
                    Source::At(p, m) => (p, m),
                },
            };
            let d = p - bi.x;
            let r2 = d.norm_squared() + eps2;
            sum += d * (params.g * m / (r2 * sqrt(r2)));
        }
        *acc = sum;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quintic_reproduces_a_quintic() {
        // x(t) = 1 + 2t − t² + 0.5t³ − 0.25t⁴ + 0.1t⁵ along each axis, sampled at 0.3 and 1.1.
        let p =
            |t: f64| 1.0 + 2.0 * t - t * t + 0.5 * t.powi(3) - 0.25 * t.powi(4) + 0.1 * t.powi(5);
        let v = |t: f64| 2.0 - 2.0 * t + 1.5 * t * t - t.powi(3) + 0.5 * t.powi(4);
        let a = |t: f64| -2.0 + 3.0 * t - 3.0 * t * t + 2.0 * t.powi(3);
        let j = |t: f64| 3.0 - 6.0 * t + 6.0 * t * t;
        let s = |t: f64| Sample {
            t,
            m: 1.0,
            x: Vec3::new(p(t), p(t), p(t)),
            v: Vec3::new(v(t), v(t), v(t)),
            a: Vec3::new(a(t), a(t), a(t)),
        };
        let q = Quintic::new(&s(0.3), &s(1.1));
        let t = 0.77;
        let [x, vv, aa, jj] = q.eval(t - 0.3);
        assert!((x.x - p(t)).abs() < 1e-14);
        assert!((vv.y - v(t)).abs() < 1e-13);
        assert!((aa.z - a(t)).abs() < 1e-12);
        assert!((jj.x - j(t)).abs() < 1e-11);
    }
}
