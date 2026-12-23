//! Shots: projectiles and light pulses fired from a moving shooter, where a light pulse meets a moving body, and
//! what an observer sees of a pulse that lights the air it passes through.
//!
//! Natural units (`c = 1`). Velocities of shooters are proper velocities `u = gamma v`.
//!
//! - A projectile fired at speed `w` along `dir` in the shooter's frame has world proper velocity
//!   `from_frame(u, dir w / sqrt(1 - w^2))`: relativistic velocity composition (see [`crate::collide`]).
//! - Light sent along `dir` in the shooter's frame has the wave vector `(1, dir)` there; boosted to the world it is
//!   `(k0, k)` with `|k| = k0`, so it travels along `k / k0` (aberration of the emitted ray).
//! - Light from event `e` meets a body moving uniformly at velocity `v` at the earliest `t >= e.t` with
//!   `|x_b(t) - e.x| = t - e.t`: a quadratic, `s^2 (1 - v^2) - 2 s (d.v) - d^2 = 0` with `s = t - e.t` and `d`
//!   the body's place at `e.t` relative to `e.x`. For `|v| < 1` it has exactly one root `s >= 0`.
//!   To aim from what is *seen*, pass the image with the time its light left, `at.t = from.t - |image|`; giving the
//!   image's place the time `from.t` answers a different question. For an observer at rest who sees a target moving at
//!   `beta` in a direction `theta` from its motion, the lead from the image is
//!   `2 atan(beta sin theta / (1 + beta cos theta))` at any distance `d`, and the flight takes
//!   `d (1 + 2 beta cos theta + beta^2) / (1 - beta^2)`. The present position is halfway in angle: the target
//!   covers `beta` times the light's path both from image to present and from present to hit, so by the sine rule the
//!   two halves of the lead have the same sine, and both are acute.
//! - Scattering. A pulse leaving `e` along unit `n` reaches the point `s` along its path at `e.t + s`. If the
//!   medium (at rest in the world) scatters a little of it in every direction, the observer at `(T, X)` sees the
//!   point `s` lit when `e.t + s + |X - e.x - n s| = T`. With `L = T - e.t` and `D = X - e.x` this gives
//!   `s = (L^2 - D^2) / (2 (L - n.D))`. The left side grows with `s` at the rate `1 - cos theta` (`theta` between
//!   `n` and the direction from the point to the observer), so the lit front is seen to move along the beam at
//!   `1 / (1 - cos theta)`: `c / 2` for a beam going straight away, `c` across the line of sight, without bound
//!   for a beam coming straight at the observer, which is seen all at once when it arrives.
//! - Hitting a moving sphere. A target that is a sphere of radius `R` in its own rest frame is contracted along its
//!   motion in the world, so "within `R` of the centre at the same world time" is the wrong test: it puts the entry
//!   up to `R (1 - 1/gamma)` too early in position. The invariant test boosts the shot's straight worldline into
//!   the target's rest frame (where the target is the sphere `|x'| = R`), solves the line-sphere entry there,
//!   and maps the entry event back. For light or a projectile on a line `x0' + w' s'` the entry is the first
//!   `s' >= 0` with `|x0' + w' s'| = R`; starting inside counts as `s' = 0`.

use crate::math::sqrt;

use crate::{
    collide::{boost_event, from_frame},
    kinematics::Event,
    vec3::Vec3,
    Error,
};

/// World proper velocity of a projectile fired at speed `w` (fraction of c, `0 <= w < 1`) along `dir`, measured
/// in the frame moving with proper velocity `u_shooter`.
pub fn projectile(u_shooter: Vec3, dir: Vec3, w: f64) -> Result<Vec3, Error> {
    if !(0.0..1.0).contains(&w) || !u_shooter.is_finite() {
        return Err(Error::OutOfRange);
    }
    let n = dir.normalized()?;
    Ok(from_frame(u_shooter, n * (w / sqrt(1.0 - w * w))))
}

/// World direction (unit) of light sent along `dir` in the frame moving with proper velocity `u_shooter`.
pub fn light_direction(u_shooter: Vec3, dir: Vec3) -> Result<Vec3, Error> {
    if !u_shooter.is_finite() {
        return Err(Error::OutOfRange);
    }
    let n = dir.normalized()?;
    let (_, k) = boost_event(-u_shooter, 1.0, n);
    k.normalized()
}

/// Where light sent from `from` meets a body that is at `at.x` at time `at.t` and moves with constant velocity `v`
/// (units of c, `|v| < 1`): the meeting event, the earliest at or after `from.t`.
pub fn light_intercept(from: Event, at: Event, v: Vec3) -> Result<Event, Error> {
    let v2 = v.norm_squared();
    if !(v2 < 1.0) || !from.x.is_finite() || !at.x.is_finite() {
        return Err(Error::OutOfRange);
    }
    let d = at.x + v * (from.t - at.t) - from.x;
    let (dd, dv) = (d.norm_squared(), d.dot(v));
    let sq = sqrt(dv * dv + (1.0 - v2) * dd);
    // the root s >= 0 of s^2 (1 - v^2) - 2 s dv - dd = 0, in the form that does not cancel
    let s = if dd == 0.0 {
        0.0
    } else if dv > 0.0 {
        (dv + sq) / (1.0 - v2)
    } else {
        dd / (sq - dv)
    };
    let t = from.t + s;
    Ok(Event::new(t, at.x + v * (t - at.t)))
}

/// A pulse leaves `from` along `n` through a medium at rest in the world that scatters it: the distance `s` along
/// the path of the point the observer at `obs` sees lit by the pulse's front right now. `None` while the light from
/// the start has not reached the observer; infinite when the observer is on the beam ahead (every point between is
/// seen at once).
pub fn scatter_front(from: Event, n: Vec3, obs: Event) -> Result<Option<f64>, Error> {
    let n = n.normalized()?;
    let l = obs.t - from.t;
    let d = obs.x - from.x;
    let dn = d.norm();
    if !l.is_finite() || !dn.is_finite() {
        return Err(Error::OutOfRange);
    }
    if l < dn {
        return Ok(None);
    }
    let den = l - n.dot(d);
    if !(den > 1e-15 * (1.0 + l)) {
        return Ok(Some(f64::INFINITY));
    }
    Ok(Some((l - dn) * (l + dn) / (2.0 * den)))
}

/// The speed (units of c) at which the observer at `obs_x` sees the lit front move along a beam that left `from_x`
/// along `n`, when it is at distance `s`: `1 / (1 - cos theta)`. Infinite for a point coming straight at them.
pub fn front_speed(from_x: Vec3, n: Vec3, s: f64, obs_x: Vec3) -> Result<f64, Error> {
    let n = n.normalized()?;
    let r = obs_x - from_x - n * s;
    let rn = r.norm();
    if !(rn > 0.0) {
        return Ok(f64::INFINITY);
    }
    let k = 1.0 - n.dot(r) / rn;
    Ok(if k > 0.0 { 1.0 / k } else { f64::INFINITY })
}

/// Where a shot meets a target that is a sphere of radius `r` in its own rest frame. The shot starts at `from` and
/// moves with world velocity `v` (`|v| <= 1`, light included); the target's centre is at `centre` and moves with
/// world proper velocity `u`. The entry is found in the target's rest frame and returned as a world event; `None`
/// if the shot misses (or is moving away from a sphere it is outside of). A shot that starts inside enters at once.
pub fn sphere_entry(
    from: Event,
    v: Vec3,
    centre: Event,
    u: Vec3,
    r: f64,
) -> Result<Option<Event>, Error> {
    if !(v.norm_squared() <= 1.0 + 1e-12)
        || !u.is_finite()
        || !(r >= 0.0)
        || !from.x.is_finite()
        || !centre.x.is_finite()
        || !from.t.is_finite()
        || !centre.t.is_finite()
    {
        return Err(Error::OutOfRange);
    }
    let (dt, dx) = (from.t - centre.t, from.x - centre.x);
    let (t0, x0) = boost_event(u, dt, dx);
    let (t1, x1) = boost_event(u, dt + 1.0, dx + v);
    let w = (x1 - x0) * (1.0 / (t1 - t0));
    let (a, b, c) = (w.norm_squared(), x0.dot(w), x0.norm_squared() - r * r);
    let s = if c <= 0.0 {
        0.0
    } else {
        let disc = b * b - a * c;
        if !(a > 0.0) || b >= 0.0 || disc < 0.0 {
            return Ok(None);
        }
        // smaller root of a s^2 + 2 b s + c = 0, in the form that does not cancel
        c / (-b + sqrt(disc))
    };
    let (t, x) = boost_event(-u, t0 + s, x0 + w * s);
    Ok(Some(Event::new(centre.t + t, centre.x + x)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::collide::gamma_of;

    fn close(a: f64, b: f64, tol: f64) -> bool {
        (a - b).abs() <= tol * (1.0 + b.abs())
    }

    #[test]
    fn a_projectile_is_composed_and_never_reaches_c() {
        let u = Vec3::X * (0.9 / sqrt(1.0 - 0.81));
        for dir in [Vec3::X, Vec3::Y, -Vec3::X, Vec3::new(1.0, 2.0, -3.0)] {
            let p = projectile(u, dir, 0.99).unwrap();
            assert!(p.norm() / gamma_of(p) < 1.0);
        }
        // forward: (0.9 + 0.5)/(1 + 0.45)
        let p = projectile(u, Vec3::X, 0.5).unwrap();
        assert!(close(p.norm() / gamma_of(p), 1.4 / 1.45, 1e-14));
        assert!(projectile(u, Vec3::X, 1.0).is_err());
    }

    #[test]
    fn light_is_aberrated_toward_the_motion_and_back() {
        let b: f64 = 0.6;
        let u = Vec3::X * (b / sqrt(1.0 - b * b));
        let n = light_direction(u, Vec3::Y).unwrap();
        assert!(close(n.x, b, 1e-14) && close(n.norm(), 1.0, 1e-14));
        // sent backward along the motion it stays backward
        let m = light_direction(u, -Vec3::X).unwrap();
        assert!(close(m.x, -1.0, 1e-14));
        // the frame's own view of the world direction is the direction it was sent in
        let back = light_direction(-u, n).unwrap();
        assert!(close(back.y, 1.0, 1e-13));
    }

    #[test]
    fn the_intercept_is_on_both_the_light_cone_and_the_body() {
        let from = Event::new(2.0, Vec3::new(1.0, -1.0, 0.5));
        let at = Event::new(0.0, Vec3::new(5.0, 3.0, -2.0));
        for v in [
            Vec3::new(0.6, 0.0, 0.0),
            Vec3::new(-0.7, 0.3, 0.1),
            Vec3::ZERO,
            Vec3::new(0.0, 0.0, 0.99),
        ] {
            let e = light_intercept(from, at, v).unwrap();
            assert!(e.t >= from.t);
            assert!(close((e.x - from.x).norm(), e.t - from.t, 1e-12));
            let body = at.x + v * (e.t - at.t);
            assert!((body - e.x).norm() < 1e-12);
        }
    }

    #[test]
    fn a_shot_aimed_from_the_image_leads_by_twice_the_angle_to_the_present_position() {
        let here = Event::new(0.0, Vec3::ZERO);
        for b in [0.0, 1e-9, 1e-3, 0.3, 0.6, 0.9, 0.99, 0.999999] {
            for k in 0..=36 {
                // theta: 0 is seen going straight away, pi coming straight in
                let (s, c) = (k as f64 * core::f64::consts::PI / 36.0).sin_cos();
                for d in [1e-6, 1.0, 1e6] {
                    let (image, v) = (Vec3::new(c, s, 0.0) * d, Vec3::X * b);
                    let hit = light_intercept(here, Event::new(-d, image), v).unwrap();
                    let now = image + v * d;
                    let angle = |p: Vec3, q: Vec3| p.cross(q).norm().atan2(p.dot(q));
                    // 1 - b^2 is known to eps / (1 - b^2)
                    let tol = 1e-14 / (1.0 - b * b);
                    let half = (b * s).atan2(1.0 + b * c);
                    assert!(close(angle(image, hit.x), 2.0 * half, tol), "b {b} k {k}");
                    // 1 + 2 b c + b^2, in the form that does not cancel for a target coming straight in near c
                    let flight = ((1.0 - b).powi(2) + 2.0 * b * (1.0 + c)) / (1.0 - b * b);
                    assert!((hit.t / d - flight).abs() <= tol * flight, "b {b} k {k}");
                    // coming straight in near c, the present position is too close to have a direction
                    if now.norm() > 1e-3 * d {
                        assert!(close(angle(image, now), half, 1e-12), "b {b} k {k}");
                    }
                }
            }
        }
    }

    #[test]
    fn the_scatter_front_is_on_the_observers_past_light_cone() {
        let from = Event::new(0.0, Vec3::new(-1.0, 1.0, 0.0));
        let obs = Event::new(3.0, Vec3::ZERO);
        let s = scatter_front(from, Vec3::X, obs).unwrap().unwrap();
        assert!(close(s, 1.75, 1e-14));
        let p = from.x + Vec3::X * s;
        assert!(close(from.t + s + (obs.x - p).norm(), obs.t, 1e-14));
        assert!(close(
            front_speed(from.x, Vec3::X, s, obs.x).unwrap(),
            0.625,
            1e-14
        ));
        // not yet seen: the start's own light is still on its way
        assert!(scatter_front(from, Vec3::X, Event::new(1.0, Vec3::ZERO))
            .unwrap()
            .is_none());
        // a beam straight at the observer: seen all at once
        let at_me = scatter_front(
            Event::new(0.0, Vec3::X * -2.0),
            Vec3::X,
            Event::new(2.0, Vec3::ZERO),
        )
        .unwrap();
        assert_eq!(at_me, Some(f64::INFINITY));
        // across the line of sight the front is seen at c; straight away at c / 2
        assert!(close(
            front_speed(Vec3::ZERO, Vec3::X, 0.0, Vec3::Y).unwrap(),
            1.0,
            1e-14
        ));
        assert!(close(
            front_speed(Vec3::ZERO, Vec3::X, 0.0, -Vec3::X).unwrap(),
            0.5,
            1e-14
        ));
    }

    #[test]
    fn a_moving_sphere_is_entered_at_its_contracted_surface() {
        // rest radius 1 at gamma = 2 along +x, centred at the origin at t = 0; light from x = 10 along -x
        let b = sqrt(0.75);
        let u = Vec3::X * (b * 2.0);
        let hit = sphere_entry(
            Event::new(0.0, Vec3::X * 10.0),
            -Vec3::X,
            Event::new(0.0, Vec3::ZERO),
            u,
            1.0,
        )
        .unwrap()
        .unwrap();
        assert!(close(hit.t, 9.5 / (1.0 + b), 1e-14));
        // the world event is on the shot and on the contracted front x = 0.5 + b t
        assert!(close(hit.x.x, 10.0 - hit.t, 1e-14) && close(hit.x.x, 0.5 + b * hit.t, 1e-14));
        // across the motion the sphere keeps its full radius: light along -y that crosses the centre's path at t = 9
        let side = sphere_entry(
            Event::new(0.0, Vec3::new(9.0 * b, 10.0, 0.0)),
            -Vec3::Y,
            Event::new(0.0, Vec3::ZERO),
            u,
            1.0,
        )
        .unwrap()
        .unwrap();
        assert!(close(side.x.y, 1.0, 1e-13) && close(side.t, 9.0, 1e-13));
        // moving away, or passing wide, misses; starting inside enters at once
        let away = sphere_entry(
            Event::new(0.0, Vec3::X * 10.0),
            Vec3::X,
            Event::new(0.0, Vec3::ZERO),
            Vec3::ZERO,
            1.0,
        );
        assert!(away.unwrap().is_none());
        let wide = sphere_entry(
            Event::new(0.0, Vec3::new(10.0, 1.5, 0.0)),
            -Vec3::X,
            Event::new(0.0, Vec3::ZERO),
            u,
            1.0,
        );
        assert!(wide.unwrap().is_none());
        let inside = sphere_entry(
            Event::new(3.0, Vec3::X * (3.0 * b)),
            Vec3::Y * 0.5,
            Event::new(0.0, Vec3::ZERO),
            u,
            1.0,
        )
        .unwrap()
        .unwrap();
        assert!(close(inside.t, 3.0, 1e-14));
        // at rest it is the plain sphere
        let rest = sphere_entry(
            Event::new(0.0, Vec3::X * 10.0),
            -Vec3::X * 0.5,
            Event::new(0.0, Vec3::ZERO),
            Vec3::ZERO,
            1.0,
        )
        .unwrap()
        .unwrap();
        assert!(close(rest.t, 18.0, 1e-14));
    }
}
