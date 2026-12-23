//! Prints the bit patterns of a fixed list of results, one per line. `tools/bits.js` runs the same list through
//! the WebAssembly build and compares: the native build and the wasm32 build must agree to the last bit.
//!
//!     cargo run -q -p srkit-wasm --example bits
use srkit_wasm::*;

fn seg(values: &[f64]) {
    for i in 0..21 {
        srkit_set(i, values.get(i as usize).copied().unwrap_or(0.0));
    }
}

fn main() {
    let g = unit_constant(14);
    let mut out: Vec<f64> = vec![g];
    // a hyperbolic boost, a brake, a circle, a steered burn and a mass-burning burn
    let kinds: [&[f64]; 5] = [
        &[
            2.0,
            2000.0,
            f64::INFINITY,
            0.1,
            -0.2,
            0.3,
            0.6,
            0.0,
            0.8,
            g,
            0.0,
        ],
        &[
            2.0, 2000.0, 2010.0, 0.1, -0.2, 0.3, 0.6, 0.0, 0.8, -0.37, 4.5,
        ],
        &[
            3.0,
            2000.0,
            f64::INFINITY,
            1.0,
            2.0,
            3.0,
            7.5,
            0.11,
            1.0,
            0.0,
            0.0,
            0.0,
            1.0,
            0.0,
            0.7,
        ],
        &[
            5.0,
            2000.0,
            f64::INFINITY,
            0.0,
            0.0,
            0.0,
            1.2,
            -0.4,
            0.3,
            0.2,
            0.9,
            -0.1,
            0.83,
        ],
        &[
            6.0,
            2000.0,
            f64::INFINITY,
            0.0,
            0.0,
            0.0,
            0.0,
            1.0,
            0.0,
            0.3,
            0.71,
            0.4,
        ],
    ];
    for k in kinds {
        seg(k);
        for t in [2000.001, 2001.7, 2009.3] {
            out.push(seg_dtau(t));
            seg_at(t);
            out.extend((0..6).map(|i: u32| srkit_get(i)));
            out.push(seg_t_of_tau(seg_dtau(t)));
        }
        out.push(seg_recv(1999.0, 3.0, -2.0, 1.0, 2000.0, f64::INFINITY));
        out.push(seg_send(
            2030.0,
            3.0,
            -2.0,
            1.0,
            f64::NEG_INFINITY,
            f64::INFINITY,
        ));
    }
    // rides, reach, optics, rockets, Kepler
    for (d, cap, stops, rt) in [
        (4.2465, f64::INFINITY, 0.0, 0.0),
        (1e5, 1e4, 1.0, 1.0),
        (2.5e6, f64::INFINITY, 0.0, 0.0),
    ] {
        trip_plan(d, g, cap, stops, rt);
        out.extend((5..21).map(|i: u32| srkit_get(i)));
        let tau = srkit_get(6) * 0.37;
        trip_state(d, g, cap, stops, rt, tau, 0);
        out.extend((1..10).map(|i: u32| srkit_get(i)));
        out.push(trip_tau_of(d, g, cap, stops, rt, d * 0.5, 1));
        out.push(trip_light_cone(
            d,
            g,
            cap,
            stops,
            rt,
            d * 0.4,
            d * 0.3,
            d * 0.01,
            0,
        ));
    }
    reach_point(1.3, g, 9.0, 0.8);
    out.extend((0..2).map(|i: u32| srkit_get(i)));
    observe(3.3, 0.2, -0.5, 0.7, 1);
    out.extend((0..6).map(|i: u32| srkit_get(i)));
    boost(0.3, -1.1, 2.0, 5.0, 1.0, 2.0, 3.0);
    out.extend((0..4).map(|i: u32| srkit_get(i)));
    out.extend([
        rocket_mass_ratio(3.7, 0.3),
        sail_rapidity(0.42),
        kepler_eccentric_anomaly(2.2, 0.6),
        black_body_luminosity(6.957e8, 5772.0),
    ]);
    // cosmology and gravity
    let (h0, om) = (flrw_planck_2018(0), flrw_planck_2018(1));
    for (code, a, b) in [
        (0, 0.0, 0.0),
        (1, 5e9, 0.0),
        (4, 13.8e9, 0.0),
        (5, 0.0, 0.0),
        (6, 13.8e9, 0.0),
        (11, 1e10, 0.0),
        (13, 13.8e9, 5e9),
        (20, g, 0.0),
        (23, 0.0, 0.0),
    ] {
        out.push(flrw(code, h0, om, a, b, 0.0));
    }
    for (code, a) in [
        (0, 0.0),
        (0, 0.9),
        (0, -0.5),
        (1, 0.9),
        (2, 0.9),
        (3, 1e9),
        (4, 1e9),
        (12, 0.7),
    ] {
        out.push(gr(code, a, 0.0, 0.0, 0.0));
    }
    out.push(gr(9, 1.98841e30, 1.496e11, 2.279e11, 6.957e8));
    // a hierarchical triple with the 1PN terms and slow light: integration, invariants, a sight and a Kepler step
    let h = grav_new(1.0, 30.0, 0.0, 1);
    grav_add(h, 1.0, 0.5, 0.0, 0.0, 0.0, 0.7, 0.0);
    grav_add(h, 0.8, -0.6, 0.0, 0.0, 0.0, -0.9, 0.1);
    grav_add(h, 0.05, 6.0, 1.0, -0.5, -0.1, 0.35, 0.02);
    grav_step(h, 0.01, 300, 1, 1);
    grav_step(h, 0.02, 100, 0, 1);
    grav_invariants(h);
    for i in 0..13 {
        out.push(srkit_get(i));
    }
    grav_seen(h, 2, 4.5, 20.0, -3.0, 2.0, -9.0, 4.0, 1.0);
    for i in 0..15 {
        out.push(srkit_get(i));
    }
    out.push(f64::from(grav_advance(h, 7.5, 1e-11, f64::INFINITY, 0)));
    for i in 0..3 {
        out.push(srkit_get(i));
    }
    grav_invariants(h);
    for i in 0..13 {
        out.push(srkit_get(i));
    }
    grav_free(h);
    // light-speed gravity and a boosted pair: the extrapolated field, then the global frame at 0.7c
    let h = grav_new(1.0, 5.0, 0.0, 0);
    grav_add(h, 0.5, 0.5, 0.0, 0.0, 0.0, 0.5, 0.0);
    grav_add(h, 0.5, -0.5, 0.0, 0.0, 0.0, -0.5, 0.0);
    grav_add(h, 0.01, 4.0, 1.0, 0.0, 0.0, 0.3, 0.1);
    grav_propagation(h, 2);
    grav_step(h, 0.01, 400, 1, 0);
    grav_set(h, 1, 0.5, -0.5, 0.0, 0.0, 0.1, -0.5, 0.0);
    grav_step(h, 0.01, 300, 0, 0);
    srkit_batch(21);
    grav_state(h);
    for i in 0..21 {
        out.push(srkit_batch_get(i));
    }
    grav_place(h, 0.0, 3.5, 0.0, 1.0, 2.0, 0.0, 0.0, 0.005, 1);
    grav_global(h, 14.0);
    for i in 0..21 {
        out.push(srkit_batch_get(i));
    }
    grav_free(h);
    // three bodies let go from a 3-4-5 triangle, through their close passes
    let h = grav_new(1.0, 1000.0, 0.0, 0);
    grav_add(h, 3.0, 1.0, 3.0, 0.0, 0.0, 0.0, 0.0);
    grav_add(h, 4.0, -2.0, -1.0, 0.0, 0.0, 0.0, 0.0);
    grav_add(h, 5.0, 1.0, -1.0, 0.0, 0.0, 0.0, 0.0);
    out.push(f64::from(grav_advance(h, 60.0, 1e-12, f64::INFINITY, 0)));
    for i in 0..3 {
        out.push(srkit_get(i));
    }
    srkit_batch(21);
    grav_state(h);
    for i in 0..21 {
        out.push(srkit_batch_get(i));
    }
    grav_free(h);
    for (i, v) in [1.0, 0.0, 0.2, 0.1, 1.3, -0.2].into_iter().enumerate() {
        srkit_set(i as u32, v);
    }
    grav_kepler(1.0, 37.5);
    for i in 0..6 {
        out.push(srkit_get(i));
    }
    // prepared batches: aberration (and its inverse) for one observer, and an inertial body's retarded points
    let dirs = [
        0.3, -0.8, 0.5, -1.0, 0.0, 0.0, 2e5, 3.0, -1e-3, 0.0, 0.0, 0.0,
    ];
    for inverse in [0, 1] {
        [1.7, -0.4, 0.9]
            .into_iter()
            .enumerate()
            .for_each(|(i, v)| srkit_set(i as u32, v));
        srkit_batch(16);
        dirs.iter()
            .enumerate()
            .for_each(|(i, &v)| srkit_batch_set(i as u32, v));
        aberrate_batch(4, inverse);
        for i in 0..16 {
            out.push(srkit_batch_get(i));
        }
    }
    let ship = [
        0.0, 0.9, 0.1, -0.3, 0.3, -3.0, 400.0, 30.0, -12.0, -2.2, 0.4, 0.1,
    ];
    ship.into_iter()
        .enumerate()
        .for_each(|(i, v)| srkit_set(i as u32, v));
    srkit_batch(24);
    [0.0, 0.0, 0.0, 1.5, -2.0, 0.25, -7.0, 3.0, 9.0]
        .into_iter()
        .enumerate()
        .for_each(|(i, v)| srkit_batch_set(i as u32, v));
    body_seen_batch(3, 1500.0, 0.0, 2.0, -1.0);
    for i in 0..24 {
        out.push(srkit_batch_get(i));
    }
    for v in out {
        println!("{:016x}", v.to_bits());
    }
}
