# AGENTS.md

Notes for coding agents (Claude Code reads this through `CLAUDE.md`). The human entry point is `README.md`; this file adds only what an agent needs to work here safely.

## What this repository is

SRKit is the engine: special relativity in 3+1 Minkowski spacetime from closed forms, in Rust, with JavaScript (WebAssembly) and Python bindings. It stands alone and depends on no application. The applications pin commits of it as git submodules:

| Repository | Uses SRKit as | Live |
|---|---|---|
| [`TonyXTYan/demo_SRKit_Navigator`](https://github.com/TonyXTYan/demo_SRKit_Navigator) | submodule `srkit/`; the Navigator was in `navigator/` here until 15 Dec 2026 | https://tonyxtyan.github.io/demo_SRKit_Navigator/ |
| `TonyXTYan/demo_SRKit_first_person` (private code) | submodule `srkit/`, pinned to a branch here with modules not yet in `main` | https://tonyxtyan.github.io/demo_SRKit_first_person/ |
| `TonyXTYan/demo_TeXCast_SRKit` (private code) | submodule `vendor/SRKit/` | https://tonyxtyan.github.io/demo_TeXCast_SRKit/ |
| `TonyXTYan/The-Special-Relativity-Game` (private) | submodule `srkit/`; its design record (question IDs such as R71.4, paths under `docs/`) is cited in comments here | not public |

This repository's own site, https://tonyxtyan.github.io/SRKit/, is built from `site/` and published from `main` by `.github/workflows/pages.yml`.

## Rules

- Work on a branch. Nothing is pushed or merged to `main` until Tony says it is ready; Pages publishes `main`.
- A change to the engine is a commit here; an application then moves its submodule pin to that commit and rebuilds its copy.
- Every physics number has a derivation or a check. Reference numbers live in one table, `oracle/oracle.csv`, and `oracle/oracle_check.py` must reproduce every row; cite rows by ID (SR-xx, DT-xx) instead of copying numbers. A new row is a commit here.
- Golden vectors in `crates/srkit-core/tests/golden/` change only on purpose: changing one is a breaking change.
- Determinism: pure-Rust `libm`, exact integer clocks, never subtract two big coordinates (README, "Determinism").
- Say when a claim is inferred rather than tested.

## Commands

From the repository root (Rust pinned by `rust-toolchain.toml`):

| What | Command |
|---|---|
| Everything below | `tools/check_all.sh` |
| Rust tests, lint, format | `cargo test --workspace --locked`, `cargo clippy --workspace --all-targets --locked -- -D warnings`, `cargo fmt --all -- --check` |
| JavaScript build and tests | `python3 -I tools/build_js.py` then `node --expose-gc tools/test_js.js` and `node tools/bits.js` |
| Oracle | `python3 oracle/oracle_check.py` (numpy, scipy, mpmath) |
| Python binding | `crates/srkit-py/README.md` |
| Site | `tools/build_site.sh` |
