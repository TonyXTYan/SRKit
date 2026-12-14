//! First-person optics: aberration and Doppler as vectors, the searchlight laws, the Penrose–Terrell circle and
//! the distance to an emission event, each checked against an independent route (the Lorentz boost of a photon's
//! four-momentum or of an event, or a finite difference on the sky).
use srkit_core::{
    kinematics::{boost_rapidity, FourVector},
    optics::{aberrate, deaberrate, emission_distance, Searchlight},
    Vec3,
};

fn v(x: f64, y: f64, z: f64) -> Vec3 {
    Vec3::new(x, y, z)
}

/// Fixed pseudo-random unit vectors (xorshift).
fn directions(count: usize) -> Vec<Vec3> {
    let mut state = 0x9E37_79B9_7F4A_7C15_u64;
    let mut next = || {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        (state >> 11) as f64 / (1u64 << 53) as f64
    };
    (0..count)
        .map(|_| {
            let z = 2.0 * next() - 1.0;
            let a = std::f64::consts::TAU * next();
            let r = (1.0 - z * z).sqrt();
            v(r * a.cos(), r * a.sin(), z)
        })
        .collect()
}

const RAPIDITIES: [Vec3; 5] = [
    Vec3::new(1e-7, 0.0, 0.0),
    Vec3::new(0.0, 0.3, 0.0),
    Vec3::new(0.6, -0.4, 0.5),
    Vec3::new(-1.5, 0.2, 1.1),
    Vec3::new(0.0, 0.0, 3.0),
];

/// The photon arriving from `toward` travels along `-toward`: four-momentum (1, -n). Boosted into the observer's
/// frame by the same pure boost, `-k'` is the seen direction and `k'^t` the Doppler factor.
#[test]
fn aberrate_is_the_boost_of_a_photon_four_momentum() {
    let mut worst_dir: f64 = 0.0;
    let mut worst_d: f64 = 0.0;
    for w in RAPIDITIES {
        for n in directions(400) {
            let s = aberrate(w, n).unwrap();
            let k = FourVector::new(1.0, -n).boost_rapidity(w);
            let seen = (-k.x) / k.x.norm();
            worst_dir = worst_dir.max(s.dir.dist(seen));
            worst_d = worst_d.max((s.doppler / k.t - 1.0).abs());
            assert!((s.dir.norm() - 1.0).abs() < 1e-15);
        }
    }
    println!("aberrate vs photon boost: direction {worst_dir:.1e}, Doppler {worst_d:.1e}");
    assert!(worst_dir < 1e-13 && worst_d < 1e-13);
}

#[test]
fn deaberrate_inverts_aberrate_and_the_doppler_factors_multiply_to_one() {
    let mut worst: f64 = 0.0;
    for w in RAPIDITIES {
        for n in directions(400) {
            let s = aberrate(w, n).unwrap();
            let back = deaberrate(w, s.dir).unwrap();
            worst = worst
                .max(back.dir.dist(n))
                .max((back.doppler / s.doppler - 1.0).abs());
            // gamma (1 + beta·n) gamma (1 - beta·n') = 1
            let beta = w * (w.norm().tanh() / w.norm());
            let g = 1.0 / (1.0 - beta.norm_squared()).sqrt();
            worst = worst.max((g * (1.0 + beta.dot(n)) * g * (1.0 - beta.dot(s.dir)) - 1.0).abs());
        }
    }
    println!("round trip: {worst:.1e}");
    assert!(worst < 1e-12);
    // at rest nothing changes
    let s = aberrate(Vec3::ZERO, v(0.0, 3.0, 4.0)).unwrap();
    assert_eq!((s.dir, s.doppler), (v(0.0, 0.6, 0.8), 1.0));
}

/// Aberration maps circles on the sky to circles: the image of a sphere's limb lies on one plane.
#[test]
fn penrose_terrell_a_sphere_looks_round() {
    let mut worst: f64 = 0.0;
    for w in RAPIDITIES.iter().chain([v(5.0, 0.0, 0.0)].iter()) {
        for c in directions(40) {
            let half = 0.15_f64;
            let e1 = c.perpendicular().normalized().unwrap();
            let e2 = c.cross(e1);
            let pts: Vec<Vec3> = (0..64)
                .map(|k| {
                    let a = k as f64 * std::f64::consts::TAU / 64.0;
                    aberrate(
                        *w,
                        c * half.cos() + (e1 * a.cos() + e2 * a.sin()) * half.sin(),
                    )
                    .unwrap()
                    .dir
                })
                .collect();
            let nrm = (pts[21] - pts[0])
                .cross(pts[42] - pts[0])
                .normalized()
                .unwrap();
            let off = nrm.dot(pts[0]);
            for p in &pts {
                worst = worst.max((nrm.dot(*p) - off).abs());
            }
        }
    }
    println!("Terrell: limb points off one plane by at most {worst:.1e}");
    assert!(worst < 1e-12);
}

/// A small patch's solid angle scales as D^-2, so surface brightness (point flux over solid angle) as D^4.
#[test]
fn searchlight_solid_angle_by_finite_difference() {
    let mut worst: f64 = 0.0;
    for w in RAPIDITIES {
        for c in directions(60) {
            let s = aberrate(w, c).unwrap();
            let p = c.perpendicular().normalized().unwrap();
            let q = c.cross(p);
            let h = 1e-5;
            let a = aberrate(w, c + p * h).unwrap().dir - s.dir;
            let b = aberrate(w, c + q * h).unwrap().dir - s.dir;
            let ratio = a.cross(b).norm() / (h * h);
            let lights = Searchlight::new(s.doppler);
            worst = worst.max((ratio / lights.solid_angle - 1.0).abs());
            assert!(
                (lights.surface_brightness / (lights.point_flux / lights.solid_angle) - 1.0).abs()
                    < 1e-14
            );
            assert!((lights.specific_intensity / lights.frequency.powi(3) - 1.0).abs() < 1e-15);
        }
    }
    println!("solid angle vs D^-2: {worst:.1e}");
    assert!(worst < 1e-4);
}

/// The emission event (-R, R n) boosted into the observer's frame sits at time -R D and distance R D.
#[test]
fn emission_distance_is_the_boosted_light_age() {
    let mut worst: f64 = 0.0;
    for w in RAPIDITIES {
        for n in directions(200) {
            let r = 7.25;
            let d = aberrate(w, n).unwrap().doppler;
            let (t, x) = boost_rapidity(w, -r, n * r);
            let rd = emission_distance(r, d);
            worst = worst
                .max((-t / rd - 1.0).abs())
                .max((x.norm() / rd - 1.0).abs());
        }
    }
    println!("emission distance: {worst:.1e}");
    assert!(worst < 1e-12);
}
