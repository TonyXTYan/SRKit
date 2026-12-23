//! Stepping to a tolerance instead of by a fixed step: close passes, very eccentric orbits and long 1PN runs.
//!
//! The fixed steps of [`crate::Scheme`] are right for a world that ticks at a steady rate and whose orbits are fairly
//! round. A close pass is over in a small part of the orbit, so a step fine enough for it is wasted everywhere else, and
//! one that is not throws the bodies out on the wrong orbit. [`System::advance`] picks its own steps.
//!
//! ## Method
//!
//! **A clock that slows down near a pass.** Count progress by `s` with `dt = ds/U`, `U` the potential energy taken
//! positive: a step in `s` is a step in time in proportion to the distance of whichever pair is close. Energy
//! conservation gives the same number from the velocities alone, `U = T + B` with `T` the kinetic energy and `B` the
//! binding energy. So a leapfrog step of `h` in `s`, each half using what it leaves alone, is
//!
//! ```text
//! drift:  δ = (h/2)/(T(v) + B),   x += δ v,   t += δ
//! kick:   δ = h/U(x),             v += δ a(x)
//! drift:  as the first.
//! ```
//!
//! For two bodies this puts every point on the exact orbit, whatever its eccentricity (a head-on collision too), and
//! errs only in the time (the logarithmic Hamiltonian: Mikkola and Tanikawa 1999, *Mon. Not. R. Astron. Soc.* 310, 745;
//! Preto and Tremaine 1999, *Astron. J.* 118, 2532).
//!
//! A massless body adds nothing to `U`, and its passes have to slow the clock too. Its pairs get a term of their own,
//! `Ω = Σ G m/r`, whose twin on the drift side is a number `W` that follows `dW/dt = Σ vᵢ·∇ᵢΩ` (Mikkola and Aarseth 2002,
//! *Celest. Mech. Dyn. Astron.* 84, 343). `U` is divided by a constant mass to have the units of `Ω`.
//!
//! **Extrapolation** (Gragg, Bulirsch and Stoer; order and step control after Hairer, Nørsett and Wanner, *Solving
//! Ordinary Differential Equations I*, §II.9). The leapfrog is symmetric, so its error over a step runs in even powers of
//! the substep: taking the step in 2, 4, 6, ... substeps and extrapolating gains two orders each time. The difference
//! of the last two estimates is held below the tolerance.
//!
//! **1PN terms** depend on velocity, which would make the kick implicit. An auxiliary velocity `w`, a second copy of
//! `v`, keeps it explicit and symmetric (Hellström and Mikkola 2010, *Celest. Mech. Dyn. Astron.* 106, 143): half a kick
//! of `v` with the force at `w`, a whole kick of `w` with the force at `v`, and the other half of `v`. The 1PN force
//! does work on the Newtonian energy, so `B` changes with it: `dB/dt = -Σ m v·a₁`.
//!
//! Not symplectic: the energy error grows with time, but from rounding or from the tolerance asked for, not from the
//! step size of a scheme. Over many thousands of round orbits a fixed [`crate::Scheme::Yoshida4`] step is cheaper.

use crate::causal::Propagation;
use crate::nbody::{eih_corrections, Body, Order, Params, System};
use alloc::vec::Vec;
use srkit_core::math::sqrt;
use srkit_core::Vec3;

/// What [`System::advance`] did.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Work {
    /// Force evaluations, rejected attempts included. A substep takes one, and at 1PN four: the Newtonian force once and
    /// the correction three times.
    pub evals: u64,
    /// Steps accepted.
    pub steps: u64,
}

/// Why [`System::advance`] stopped early. The system is left whole, at the time `t` it had reached.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Unfinished {
    /// `dt` is not finite, or the tolerance is not a number.
    BadInput,
    /// The field is delayed ([`Propagation`] other than `Instant`): it needs a history on a steady clock, so use
    /// [`System::step`].
    Delayed,
    /// The budget of force evaluations ran out.
    Budget,
    /// No step is small enough: the state is not finite, or two bodies are at the same point.
    Stuck,
}

/// Substeps of row `k` of the extrapolation table.
const fn substeps(k: usize) -> usize {
    2 * (k + 1)
}
/// Last row: 18 substeps, order 18.
const K_MAX: usize = 8;
/// A step may end this far from the time asked for, relative to its own length; an ordinary leapfrog step, whose error
/// goes with the cube of it, covers the rest.
const NEAR: f64 = 1e-6;

/// The state being extrapolated: positions, velocities (and auxiliary velocities at 1PN) in one list, then `(t, W, B)`,
/// `t` counted from the start of the step and `B` over the constant mass.
type State = Vec<Vec3>;

/// The constants of a run and its workspace.
struct Flow<'a> {
    params: &'a Params,
    n: usize,
    /// masses, with room for positions and velocities when the 1PN force is asked for
    bodies: Vec<Body>,
    acc: Vec<Vec3>,
    grad: Vec<Vec3>,
    pn: Vec<Vec3>,
    /// one over the constant mass that `U` is divided by, 0 if no two massive bodies pull on each other
    per_mass: f64,
    evals: u64,
}

impl Flow<'_> {
    fn one_pn(&self) -> bool {
        self.params.order == Order::OnePn
    }

    /// Newtonian accelerations and `∇Ω` at the positions `x`. Returns `(U, Ω)`.
    fn field(&mut self, x: &[Vec3]) -> (f64, f64) {
        let eps2 = self.params.softening * self.params.softening;
        self.acc.fill(Vec3::ZERO);
        self.grad.fill(Vec3::ZERO);
        let (mut u, mut omega) = (0.0, 0.0);
        for i in 0..self.n {
            for j in (i + 1)..self.n {
                let (mi, mj) = (self.bodies[i].m, self.bodies[j].m);
                let g = self.params.g;
                let d = x[j] - x[i];
                let r2 = d.norm_squared() + eps2;
                let inv_r = 1.0 / sqrt(r2);
                let pull = d * (inv_r / r2);
                self.acc[i] += pull * (g * mj);
                self.acc[j] -= pull * (g * mi);
                if mi > 0.0 && mj > 0.0 {
                    u += g * mi * mj * inv_r;
                } else {
                    let light = g * (mi + mj);
                    omega += light * inv_r;
                    self.grad[i] += pull * light;
                    self.grad[j] -= pull * light;
                }
            }
        }
        self.evals += 1;
        (u, omega)
    }

    /// Kinetic energy at the velocities `v`.
    fn kinetic(&self, v: &[Vec3]) -> f64 {
        self.bodies
            .iter()
            .zip(v)
            .map(|(b, v)| 0.5 * b.m * v.norm_squared())
            .sum()
    }

    /// The 1PN accelerations at positions `x` and velocities `v`.
    fn post_newtonian(&mut self, x: &[Vec3], v: &[Vec3]) {
        for ((b, x), v) in self.bodies.iter_mut().zip(x).zip(v) {
            (b.x, b.v) = (*x, *v);
        }
        eih_corrections(self.params.g, &self.bodies, &mut self.pn);
        self.evals += 1;
        let inv_c2 = 1.0 / (self.params.c * self.params.c);
        for a in &mut self.pn {
            *a = *a * inv_c2;
        }
    }

    /// `y` after `m` leapfrog substeps that together advance `s` by `h`.
    fn leap(&mut self, y: &State, h: f64, m: usize) -> State {
        let n = self.n;
        let mut y = y.clone();
        let end = y.len() - 1;
        let h = h / m as f64;
        let per_mass = self.per_mass;
        let drift = |f: &Self, y: &mut State, h: f64| {
            let dt = h / (f.kinetic(&y[n..2 * n]) * per_mass + y[end].z + y[end].y);
            for i in 0..n {
                let v = y[n + i];
                y[i] += v * dt;
            }
            y[end].x += dt;
        };
        drift(self, &mut y, 0.5 * h);
        for k in 1..=m {
            let (u, omega) = self.field(&y[..n]);
            let dt = h / (u * per_mass + omega);
            let mut rise = 0.0;
            if self.one_pn() {
                self.post_newtonian(&y[..n], &y[2 * n..3 * n]);
                for i in 0..n {
                    rise += 0.5 * y[n + i].dot(self.grad[i]);
                    y[n + i] += (self.acc[i] + self.pn[i]) * (0.5 * dt);
                }
                self.post_newtonian(&y[..n], &y[n..2 * n]);
                let mut power = 0.0;
                for i in 0..n {
                    y[2 * n + i] += (self.acc[i] + self.pn[i]) * dt;
                    power += self.bodies[i].m * y[n + i].dot(self.pn[i]);
                }
                y[end].z -= dt * power * per_mass;
                self.post_newtonian(&y[..n], &y[2 * n..3 * n]);
                for i in 0..n {
                    y[n + i] += (self.acc[i] + self.pn[i]) * (0.5 * dt);
                    rise += 0.5 * y[n + i].dot(self.grad[i]);
                }
            } else {
                for i in 0..n {
                    let kick = self.acc[i] * dt;
                    rise += (y[n + i] + kick * 0.5).dot(self.grad[i]);
                    y[n + i] += kick;
                }
            }
            y[end].y += dt * rise;
            drift(self, &mut y, if k == m { 0.5 * h } else { h });
        }
        y
    }

    /// `ds/dt` at the state `y`, from the drift side.
    fn pace(&self, y: &State) -> f64 {
        let end = y[y.len() - 1];
        self.kinetic(&y[self.n..2 * self.n]) * self.per_mass + end.z + end.y
    }

    /// What an error of 1 means for each entry of the state: for a body, its distance from the nearest one that pulls
    /// it, and the speed that goes with that; for the time, the shortest of these passing times.
    fn scales(&self, y: &State) -> State {
        let n = self.n;
        let mut out = y.clone();
        let eps2 = self.params.softening * self.params.softening;
        let mut shortest = f64::INFINITY;
        for i in 0..n {
            let (mut d2, mut speed) = (f64::INFINITY, 0.0);
            for j in 0..n {
                let pull = self.params.g * (self.bodies[i].m + self.bodies[j].m);
                let r2 = (y[j] - y[i]).norm_squared() + eps2;
                if j != i && pull > 0.0 && r2 < d2 {
                    d2 = r2;
                    speed = (y[n + j] - y[n + i]).norm() + sqrt(pull / sqrt(r2));
                }
            }
            let d = sqrt(d2);
            if speed > 0.0 {
                shortest = shortest.min(d / speed);
            }
            out[i] = Vec3::new(d, y[i].norm(), 0.0);
            out[n + i] = Vec3::new(speed, y[n + i].norm(), 0.0);
            if self.one_pn() {
                out[2 * n + i] = out[n + i];
            }
        }
        let end = y.len() - 1;
        out[end] = Vec3::new(shortest, self.pace(y), 0.0);
        out
    }

    /// The size of the difference `e` between two estimates, 1 being the tolerance.
    fn size(&self, e: &State, scales: &State, tol: f64) -> f64 {
        // an entry cannot be held closer than the rounding of the coordinates it is read from
        let of = |e: f64, s: Vec3| e / (tol * s.x + 4.0 * f64::EPSILON * s.y);
        let end = e.len() - 1;
        let time = (e[end].x / scales[end].x).abs();
        let mut worst = (time + ((e[end].y + e[end].z) / scales[end].y).abs()) / tol;
        for (e, s) in e[..end].iter().zip(scales) {
            let v = of(e.norm(), *s);
            // so that a NaN is kept
            if !(v <= worst) {
                worst = v;
            }
        }
        worst
    }
}

impl System {
    /// Advance by exactly `dt` (either sign), to a relative tolerance `tol` per step, with steps of its own choosing
    /// ([`crate::adaptive`]).
    ///
    /// * `tol`: the error allowed in one step, as a fraction of each body's distance from its nearest neighbour and of
    ///   their relative speed. `1e-10` is a good start; values are held to `[1e-14, 1e-3]`. The error at the end is
    ///   this added up over the steps, times whatever the motion itself amplifies.
    /// * `max_evals`: give up after this many force evaluations, a guard for a world that must keep running.
    ///
    /// Newtonian or 1PN gravity, softened or not, but not a delayed field. On an error the system is left at the last
    /// good step, so the call can be repeated for the time that is left.
    pub fn advance(&mut self, dt: f64, tol: f64, max_evals: u64) -> Result<Work, Unfinished> {
        if !dt.is_finite() || tol.is_nan() {
            return Err(Unfinished::BadInput);
        }
        if self.params.propagation != Propagation::Instant {
            return Err(Unfinished::Delayed);
        }
        let mut work = Work::default();
        if dt == 0.0 {
            return Ok(work);
        }
        let tol = tol.clamp(1e-14, 1e-3);
        let t_start = self.t;
        let params = self.params;
        let n = self.bodies.len();
        // Work about the centre of mass, and for Newtonian gravity in its frame: nothing is lost to a large common
        // position or speed.
        let massive = self.mass() > 0.0;
        let (x_c, v_c) = if massive {
            self.centre_of_mass()
        } else {
            (Vec3::ZERO, Vec3::ZERO)
        };
        let one_pn = params.order == Order::OnePn;
        let v_c = if one_pn { Vec3::ZERO } else { v_c };
        let mut flow = Flow {
            params: &params,
            n,
            bodies: self.bodies.clone(),
            acc: alloc::vec![Vec3::ZERO; n],
            grad: alloc::vec![Vec3::ZERO; n],
            pn: alloc::vec![Vec3::ZERO; n],
            per_mass: 0.0,
            evals: 0,
        };
        let mut y: State = self.bodies.iter().map(|b| b.x - x_c).collect();
        y.extend(self.bodies.iter().map(|b| b.v - v_c));
        if one_pn {
            y.extend_from_within(n..2 * n);
        }
        let (u, omega) = flow.field(&y[..n]);
        if u + omega == 0.0 {
            // nothing pulls on anything
            for b in &mut self.bodies {
                b.x += b.v * dt;
            }
            self.t = t_start + dt;
            return Ok(work);
        }
        if u > 0.0 {
            // a mean reduced mass: U over it is Σ G (mᵢ + mⱼ)/rᵢⱼ now
            let mut sum = 0.0;
            for (i, a) in flow.bodies.iter().enumerate() {
                for (j, b) in flow.bodies.iter().enumerate().skip(i + 1) {
                    if a.m > 0.0 && b.m > 0.0 {
                        let r2 = (y[j] - y[i]).norm_squared() + params.softening * params.softening;
                        sum += params.g * (a.m + b.m) / sqrt(r2);
                    }
                }
            }
            flow.per_mass = sum / u;
        }
        let bound = (u - flow.kinetic(&y[n..2 * n])) * flow.per_mass;
        y.push(Vec3::new(0.0, omega, bound));
        let end = y.len() - 1;
        let mut carry: State = alloc::vec![Vec3::ZERO; y.len()];

        // the cost of the table down to each row
        let mut cost = [0.0f64; K_MAX + 1];
        let mut sum = 0.0;
        for (k, c) in cost.iter_mut().enumerate() {
            sum += substeps(k) as f64;
            *c = sum;
        }
        let mut aim = ((0.5 - 0.6 * libm::log10(tol)) as usize).clamp(2, K_MAX - 1);
        let mut done = 0.0; // time covered
        let mut scales = flow.scales(&y);
        let dir = if dt > 0.0 { 1.0 } else { -1.0 };
        let mut h = 0.3 * scales[end].x * scales[end].y; // length of the step in s, positive
        let mut last = false; // this step ends at `dt`
        let result = loop {
            let left = (dt - done).abs();
            let whole = left * scales[end].y;
            if h >= whole && !last {
                last = true;
                h = whole;
                if left < 0.1 * scales[end].x {
                    // a short one, as for the next frame of a game: the pace half way there is a better guess
                    let half = 0.5 * dir * left;
                    let mid: Vec<Vec3> = (0..n).map(|i| y[i] + y[n + i] * half).collect();
                    let (u, omega) = flow.field(&mid);
                    h = left * (u * flow.per_mass + omega);
                }
            }
            let mut table: Vec<State> = Vec::with_capacity(K_MAX + 1);
            let mut lens = [0.0f64; K_MAX + 1]; // best length of a step that ends in row k
            let mut rate = [f64::INFINITY; K_MAX + 1]; // and its work per unit of s
            let mut good = None;
            let mut retry = 0.25 * h;
            for k in 0..=(aim + 1).min(K_MAX) {
                let mut row = flow.leap(&y, dir * h, substeps(k));
                for (r, y) in row.iter_mut().zip(&y) {
                    *r -= *y;
                }
                // Aitken and Neville: `table[j]` holds the last row's entry of column j
                for (j, above) in table.iter_mut().enumerate() {
                    let q = substeps(k) as f64 / substeps(k - 1 - j) as f64;
                    let next: State = row
                        .iter()
                        .zip(above.iter())
                        .map(|(r, a)| *r + (*r - *a) * (1.0 / (q * q - 1.0)))
                        .collect();
                    *above = core::mem::replace(&mut row, next);
                }
                table.push(row);
                if k == 0 {
                    continue;
                }
                let gap: State = table[k]
                    .iter()
                    .zip(&table[k - 1])
                    .map(|(a, b)| *a - *b)
                    .collect();
                let err = flow.size(&gap, &scales, tol);
                if !err.is_finite() {
                    break;
                }
                let power = 1.0 / (2 * k + 1) as f64;
                let least = libm::pow(0.02, power);
                let grow = 0.94 * libm::pow(0.65 / err.max(1e-300), power);
                lens[k] = h * grow.max(0.25 * least).min(1.0 / least);
                rate[k] = cost[k] / lens[k];
                // the last step may be short enough to need fewer rows
                if err <= 1.0 && (last || k + 1 >= aim) {
                    good = Some(k);
                    break;
                }
                // give up on this step as soon as the rows left cannot save it
                let gain = if k + 1 == aim {
                    (substeps(aim) * substeps((aim + 1).min(K_MAX))) as f64 / 4.0
                } else if k == aim {
                    substeps((aim + 1).min(K_MAX)) as f64 / 2.0
                } else {
                    f64::INFINITY
                };
                if err > gain * gain {
                    retry = lens[k].min(0.7 * h);
                    break;
                }
                retry = lens[k].min(0.9 * h);
            }
            work.evals = flow.evals;
            let out_of_budget = work.evals >= max_evals;
            let Some(k) = good else {
                h = retry.min(0.9 * whole);
                last = false;
                if !(h > 1e-14 * whole) {
                    break Err(Unfinished::Stuck);
                }
                if out_of_budget {
                    break Err(Unfinished::Budget);
                }
                continue;
            };
            let rise = &table[k];
            let step = rise[end].x;
            let over = dir * step - left;
            if over > NEAR * step.abs() {
                // past the end: shorten it in proportion, which misses by a second-order amount
                h *= left / step.abs();
                if out_of_budget {
                    break Err(Unfinished::Budget);
                }
                continue;
            }
            for ((y, c), r) in y.iter_mut().zip(&mut carry).zip(rise) {
                // compensated: what each sum rounds off is carried to the next
                let add = *r + *c;
                let next = *y + add;
                *c = add - (next - *y);
                *y = next;
            }
            (y[end].x, carry[end].x) = (0.0, 0.0);
            if omega > 0.0 {
                // W equals Ω on the exact path, so it can start each step from there
                (y[end].y, carry[end].y) = (flow.field(&y[..n]).1, 0.0);
            }
            last = false;
            done += step;
            work.steps += 1;
            work.evals = flow.evals;
            if over.abs() <= NEAR * step.abs() {
                break Ok(work);
            }
            if out_of_budget {
                break Err(Unfinished::Budget);
            }
            scales = flow.scales(&y);
            // the next row to aim at, and the length that suits it
            let mut best = k;
            if k > 1 && rate[k - 1] < 0.8 * rate[k] {
                best = k - 1;
            } else if rate[k] < 0.9 * rate[k - 1] {
                best = k + 1;
            }
            let next_aim = best.clamp(2, K_MAX - 1);
            h = if next_aim <= k {
                lens[next_aim]
            } else {
                lens[k] * cost[next_aim] / cost[k]
            };
            aim = next_aim;
        };
        // back to the caller's frame, at the time reached
        for (i, b) in self.bodies.iter_mut().enumerate() {
            b.x = x_c + v_c * done + (y[i] + carry[i]);
            b.v = v_c + (y[n + i] + carry[n + i]);
        }
        match result {
            Ok(work) => {
                let rest = dt - done;
                if rest != 0.0 {
                    self.verlet(t_start + done, rest);
                }
                self.t = t_start + dt;
                Ok(work)
            }
            Err(e) => {
                self.t = t_start + done;
                Err(e)
            }
        }
    }
}
