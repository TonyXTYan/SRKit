//! Fast rigid bodies against `tests/golden/fast_body.txt`: which event of a body point is seen, and what its clock
//! reads there, worked out by `tools/golden_fast_body.py` at 80 digits in the body's own frame.
use srkit_core::body::{InertialView, Motion, PointEvent, RigidBody};
use srkit_core::lorentz::Quat;
use srkit_core::{Event, Vec3};

const GOLDEN: &str = include_str!("golden/fast_body.txt");
const EPS: f64 = f64::EPSILON;

fn parse(list: &str) -> Vec<f64> {
    list.split(',').map(|v| v.parse().unwrap()).collect()
}

fn v(s: &[f64]) -> Vec3 {
    Vec3::new(s[0], s[1], s[2])
}

/// The misfits of the event (its time and place) and of the clock, in units of what rounding allows.
///
/// Rounding the inputs moves the light time `u` by a relative `ε` times the condition number, and the coordinates
/// by `ε` of their size; the clock turns a coordinate time into `1/γ` of it, and adds `v·r`.
fn misfit(got: PointEvent, want: &[f64], e: Event, coordinates: f64, clock: f64) -> (f64, f64) {
    let u = e.t - want[0];
    let slip = EPS * (u * want[5] + coordinates + u);
    let there = (got.t - want[0]).abs().max((got.x - v(&want[1..])).norm()) / slip;
    let g = got.w.norm().cosh();
    (there, (got.tau - want[4]).abs() / (slip / g + EPS * clock))
}

#[test]
fn golden_fast_bodies() {
    let mut worst = [[0.0_f64; 2]; 3];
    let mut rows = 0;
    let mut failures = vec![];
    for line in GOLDEN.lines() {
        let mut parts = line.split(';');
        let case = parts.next().unwrap();
        let i = parse(parts.next().unwrap());
        let want = parse(parts.next().unwrap());
        let mut check = |which: usize, m: (f64, f64)| {
            worst[which][0] = worst[which][0].max(m.0);
            worst[which][1] = worst[which][1].max(m.1);
            // written so that a NaN fails
            if !(m.0 < 16.0 && m.1 < 16.0) {
                failures.push(format!("{which} {m:?}: {line}"));
            }
        };
        match case {
            "inertial" => {
                let rotation = Quat::from_rotation_vector(v(&i[7..]));
                let body = RigidBody::inertial(i[0], v(&i[1..]), v(&i[4..]), rotation);
                let (xi, e) = (v(&i[10..]), Event::new(i[13], v(&i[14..])));
                let size = i[0].abs() + v(&i[1..]).norm() + xi.norm() + e.t.abs() + e.x.norm();
                let one = body.seen(xi, e).unwrap().at;
                let many = InertialView::new(&body).unwrap().seen(xi, e).at;
                check(0, misfit(one, &want, e, size, xi.norm()));
                check(1, misfit(many, &want, e, size, xi.norm()));
            }
            "coast" => {
                let (q, after) = (i[0], i[1] == 1.0);
                let body = RigidBody {
                    motion: Motion::Born {
                        pivot: Event::new(i[3], v(&i[4..])),
                        n: Vec3::X,
                        alpha: i[2],
                        qa: if after { 0.0 } else { q },
                        qb: if after { q } else { 0.0 },
                    },
                    rotation: Quat::IDENTITY,
                };
                let (xi, e) = (v(&i[7..]), Event::new(i[10], v(&i[11..])));
                let rho = 1.0 / i[2] + xi.x;
                let size = e.t.abs() + e.x.norm() + rho * q.cosh() + v(&i[4..]).norm();
                let one = body.seen(xi, e).unwrap().at;
                check(2, misfit(one, &want, e, size, rho * q.abs()));
            }
            _ => panic!("unknown case {case}"),
        }
        rows += 1;
    }
    println!(
        "worst [event, clock], in roundings: seen {:.2?}, view {:.2?}, coast {:.2?}",
        worst[0], worst[1], worst[2]
    );
    assert_eq!(rows, 400);
    assert!(
        failures.is_empty(),
        "{} fail\n{}",
        failures.len(),
        failures[..failures.len().min(5)].join("\n")
    );
}
