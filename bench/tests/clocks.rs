//! Round 17: the exact arrival decision in 32-bit limbs (`src/clocks.rs`) against SRKit's own, bytewise, on every
//! test vector (`src/clockvec.rs`): the one-at-a-time port of the WGSL kernel and the SIMD lanes. The GPU itself is
//! checked against the same vectors in CI by `web/clocks_gpu.mjs`, and the vectors against Python's unbounded
//! integers by `tools/clocks_oracle.py`.
use srkit_bench::clocks::{self, Res32};
use srkit_bench::clockvec;
use srkit_core::causal::{GridVec, Resolution};
use srkit_core::time::Timestamp;

#[test]
fn limb_port_and_lanes_match_srkit_on_every_vector() {
    let (sets, notes) = clockvec::all(1);
    assert!(sets.len() >= 90, "{} sets", sets.len());
    let mut items = 0;
    for s in &sets {
        assert_eq!(s.port(), s.expected, "port, {}", s.label);
        assert_eq!(s.lanes(), s.expected, "lanes, {}", s.label);
        items += s.expected.len();
    }
    assert!(items > 50_000, "{items} items");
    // every code turns up: spacelike, null and timelike, arrived or not, and overflow
    let all: Vec<u32> = sets.iter().flat_map(|s| s.expected.iter().copied()).collect();
    for c in [0, 1, 2, 5, 6, 8] {
        assert!(all.contains(&c), "no item with code {c}");
    }
    // the scene: "arrived by this tick" agrees with SRKit's settled arrival tick, at rest and moving
    for (label, differ) in notes {
        assert_eq!(differ, 0, "{label}");
    }
}

/// The 16-bit-half product is exact for every pair of extremes.
#[test]
fn mul32_is_exact() {
    let vals = [0u32, 1, 2, 0xffff, 0x1_0000, 0x1_0001, 0x7fff_ffff, 0x8000_0000, 0xffff_fffe, u32::MAX];
    for &a in &vals {
        for &b in &vals {
            let (lo, hi) = clocks::port::mul32(a, b);
            assert_eq!(u64::from(lo) | (u64::from(hi) << 32), u64::from(a) * u64::from(b), "{a} x {b}");
        }
    }
}

/// A light-second at the millisecond-metre clock, by hand: 999 ms is spacelike, 1,000 ms null and arrived.
#[test]
fn one_light_second() {
    let r = Res32::new(Resolution::MILLISECOND_METRE);
    let e = Timestamp::<6>::from_decimal("1000000000000000000000000000000000000000").unwrap();
    let dx = clocks::grid_limbs(GridVec::new(299_792_458, 0, 0));
    for (ms, want) in [(999u64, 0), (1000, 1 | clocks::ARRIVED), (1001, 2 | clocks::ARRIVED)] {
        let t = e.checked_add(srkit_core::time::Duration::from_unsigned_millis(ms)).unwrap();
        assert_eq!(clocks::port::pair(&clocks::limbs(e), &clocks::limbs(t), &dx, r), want, "{ms} ms");
        // and the other way round: the order is the same, nothing has arrived
        assert_eq!(clocks::port::pair(&clocks::limbs(t), &clocks::limbs(e), &dx, r), want & 3, "-{ms} ms");
    }
}
