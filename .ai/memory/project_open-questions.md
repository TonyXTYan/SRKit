# Open questions

Date: 26 Dec 2026. Status: open; each is Tony's to decide. Recommend, don't settle.

- **Where would a GPU module live:** in SRKit but outside its determinism contract, or in a package of its own? And does `packRelative` belong in `srkit-core` or `srkit-gravity`? ([`bench/GPU-PLAN.md`](../../bench/GPU-PLAN.md))
- **Bindings.** Error bars, units and signatures are Rust only. JavaScript and Python were offered. The log and the diagrams are not in JavaScript, and much of the kit is not in Python (README, "Limits").
- **Published names.** Nothing is on crates.io, npm or PyPI, and every crate is `publish = false`, until a name is chosen.

Open pull requests that these notes leave alone: 11 (labs with gravity added on).
