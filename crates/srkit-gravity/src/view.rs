//! What an observer sees of the bodies: the past light cone over a recorded history.
//!
//! The dynamics run in the global frame with instantaneous gravity ([`crate::nbody`]); light does not. An
//! observer at the event `(t, x)` sees body `i` where it was at the retarded time `tᵣ`, the latest root of
//!
//! ```text
//! c (t − tᵣ) = |x − xᵢ(tᵣ)|.
//! ```
//!
//! [`History`] keeps the bodies' states at the recorded times and interpolates between them with cubic Hermite
//! polynomials (position and velocity match at both ends, error `O(h⁴)` in the sample spacing `h`).
//! [`seen`] turns a retarded state into what the observer's eye or camera gets: the direction in the
//! observer's rest frame (relativistic aberration for a pure boost from the global frame, axes kept parallel)
//! and the Doppler factor, which includes both the observer's and the source's motion
//! (`srkit_core::optics::playback`).
//!
//! Gravitational redshift and light bending are left out: both are of order `G M/(r c²)`, the same order as the
//! 1PN corrections (see the crate's notes on small `c`).

use alloc::vec::Vec;
use srkit_core::{optics, Vec3};

use crate::nbody::System;

/// Recorded states of a fixed set of bodies at increasing times.
#[derive(Clone, Debug, Default)]
pub struct History {
    n: usize,
    times: Vec<f64>,
    /// `states[k * n + i]` is body `i` at `times[k]`: position, velocity.
    states: Vec<(Vec3, Vec3)>,
}

impl History {
    /// An empty history for `n` bodies.
    pub fn new(n: usize) -> Self {
        Self {
            n,
            times: Vec::new(),
            states: Vec::new(),
        }
    }

    /// Number of bodies.
    pub fn bodies(&self) -> usize {
        self.n
    }

    /// Number of recorded samples.
    pub fn len(&self) -> usize {
        self.times.len()
    }

    /// Whether nothing is recorded.
    pub fn is_empty(&self) -> bool {
        self.times.is_empty()
    }

    /// Recorded times.
    pub fn times(&self) -> &[f64] {
        &self.times
    }

    /// Append the system's current state. Ignored unless the system has this history's number of bodies and
    /// its time is later than the last sample.
    pub fn record(&mut self, system: &System) -> bool {
        if system.bodies.len() != self.n || self.times.last().is_some_and(|&t| !(system.t > t)) {
            return false;
        }
        self.times.push(system.t);
        self.states.extend(system.bodies.iter().map(|b| (b.x, b.v)));
        true
    }

    /// Drop samples older than `t`, keeping the last one at or before it so `t` stays covered.
    pub fn forget_before(&mut self, t: f64) {
        let k = self.times.partition_point(|&s| s <= t);
        if k > 1 {
            let drop = k - 1;
            self.times.drain(..drop);
            self.states.drain(..drop * self.n);
        }
    }

    /// Body `i`'s state at time `t`, by cubic Hermite interpolation; `None` outside the recorded span.
    pub fn state(&self, i: usize, t: f64) -> Option<(Vec3, Vec3)> {
        if i >= self.n || self.times.is_empty() {
            return None;
        }
        let last = self.times.len() - 1;
        if !(t >= self.times[0] && t <= self.times[last]) {
            return None;
        }
        let k = self
            .times
            .partition_point(|&s| s <= t)
            .clamp(1, last.max(1))
            - 1;
        if last == 0 {
            return Some(self.states[i]);
        }
        Some(self.hermite(i, k, t))
    }

    fn hermite(&self, i: usize, k: usize, t: f64) -> (Vec3, Vec3) {
        let (t0, t1) = (self.times[k], self.times[k + 1]);
        let (x0, v0) = self.states[k * self.n + i];
        let (x1, v1) = self.states[(k + 1) * self.n + i];
        let h = t1 - t0;
        let s = (t - t0) / h;
        let (s2, s3) = (s * s, s * s * s);
        let h00 = 2.0 * s3 - 3.0 * s2 + 1.0;
        let h10 = s3 - 2.0 * s2 + s;
        let h01 = -2.0 * s3 + 3.0 * s2;
        let h11 = s3 - s2;
        let x = x0 * h00 + v0 * (h10 * h) + x1 * h01 + v1 * (h11 * h);
        let d00 = (6.0 * s2 - 6.0 * s) / h;
        let d10 = 3.0 * s2 - 4.0 * s + 1.0;
        let d01 = (-6.0 * s2 + 6.0 * s) / h;
        let d11 = 3.0 * s2 - 2.0 * s;
        let v = x0 * d00 + v0 * d10 + x1 * d01 + v1 * d11;
        (x, v)
    }

    /// The latest time `tᵣ ≤ t` at which light from body `i` leaves to reach `x` at `t`, with the body's state
    /// then. `None` if the light left before the first sample or `t` is after the last one.
    ///
    /// The search walks back from the newest sample to the first that is outside the observer's past light
    /// cone, then bisects the Hermite segment (60 halvings, to the rounding of `t`). While every body is slower
    /// than `c` the root is unique. A body faster than `c`, which Newtonian gravity allows when `c` is small,
    /// can cross the light cone more than once; the latest crossing (the newest image) is returned.
    pub fn retarded(&self, i: usize, t: f64, x: Vec3, c: f64) -> Option<Retarded> {
        if i >= self.n || self.times.is_empty() || !(c > 0.0) {
            return None;
        }
        let last = self.times.len() - 1;
        if !(t <= self.times[last]) {
            return None;
        }
        let gap = |s: f64, p: Vec3| c * (t - s) - (x - p).norm();
        // g(s) = c (t − s) − |x − x(s)|: negative inside the cone (too recent), positive outside.
        let mut k = last;
        let mut newer: Option<usize> = None;
        loop {
            let s = self.times[k];
            let p = self.states[k * self.n + i].0;
            if s <= t && gap(s, p) >= 0.0 {
                break;
            }
            if k == 0 {
                return None;
            }
            newer = Some(k);
            k -= 1;
        }
        let s = self.times[k];
        let (p, v) = self.states[k * self.n + i];
        if gap(s, p) == 0.0 || newer.is_none() {
            // Exactly on the cone at a sample (or the observer's time is the last sample).
            return (gap(s, p) == 0.0).then_some(Retarded { t: s, x: p, v });
        }
        // Root between samples k and k+1.
        let (mut lo, mut hi) = (s, self.times[k + 1].min(t));
        for _ in 0..60 {
            let mid = 0.5 * (lo + hi);
            let (p, _) = self.hermite(i, k, mid);
            if gap(mid, p) >= 0.0 {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        let tr = 0.5 * (lo + hi);
        let (p, v) = self.hermite(i, k, tr);
        Some(Retarded { t: tr, x: p, v })
    }
}

/// Where and when the light an observer receives left a body.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Retarded {
    /// Emission time, in the global frame.
    pub t: f64,
    /// The body's position at emission.
    pub x: Vec3,
    /// The body's velocity at emission.
    pub v: Vec3,
}

/// What an observer sees of one body.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sight {
    /// The emission event and the body's state then.
    pub emitted: Retarded,
    /// Unit direction towards the image in the global frame (no aberration).
    pub direction_global: Vec3,
    /// Unit direction towards the image in the observer's rest frame, axes parallel to the global ones: the
    /// global direction aberrated towards the observer's motion.
    pub direction: Vec3,
    /// Distance from the emission event to the observer, in the global frame.
    pub distance: f64,
    /// Received over emitted frequency (also the rate at which the body's clock is seen to run, and the
    /// apparent speed-up of its orbit): `√((1 − βₛ²)/(1 − βₒ²)) (1 + n·βₒ)/(1 + n·βₛ)` with `n` towards the
    /// image. NaN if either speed is at or above `c`.
    pub doppler: f64,
}

/// What an observer at `(t, x)` moving at `v` (global frame) sees of body `i` in `history`.
///
/// `c` must be the same speed of light as the system's. Returns `None` where [`History::retarded`] does, or
/// when the observer is at the body's position.
pub fn seen(history: &History, i: usize, t: f64, x: Vec3, v: Vec3, c: f64) -> Option<Sight> {
    let r = history.retarded(i, t, x, c)?;
    let d = r.x - x;
    let distance = d.norm();
    if !(distance > 0.0) {
        return None;
    }
    let n = d / distance;
    let beta = v / c;
    let beta_s = r.v / c;
    let doppler = if beta.norm_squared() < 1.0 && beta_s.norm_squared() < 1.0 {
        optics::playback(beta, n, beta_s)
    } else {
        f64::NAN
    };
    Some(Sight {
        emitted: r,
        direction_global: n,
        direction: aberrate(n, beta),
        distance,
        doppler,
    })
}

/// The direction towards a source, `n` (unit), as seen by an observer moving at `beta` (fraction of `c`),
/// axes parallel to the global ones.
///
/// The incoming photon travels along `k = −n`. Under the boost, `k∥′ = (k∥ − β)/(1 − β·k)` and
/// `k⊥′ = k⊥/(γ (1 − β·k))`, so `n′ = −k′` leans towards the direction of motion. Returns `n` unchanged at rest
/// and NaN components for `|beta| ≥ 1`.
pub fn aberrate(n: Vec3, beta: Vec3) -> Vec3 {
    let b2 = beta.norm_squared();
    if b2 == 0.0 {
        return n;
    }
    if !(b2 < 1.0) {
        return Vec3::new(f64::NAN, f64::NAN, f64::NAN);
    }
    let gamma = 1.0 / srkit_core::math::sqrt(1.0 - b2);
    let b = srkit_core::math::sqrt(b2);
    let u = beta / b;
    let npar = n.dot(u);
    let nperp = n - u * npar;
    let denom = 1.0 + n.dot(beta);
    let par = (npar + b) / denom;
    let perp = nperp / (gamma * denom);
    let out = u * par + perp;
    out / out.norm()
}
