# Contributing

Thank you for helping with SRKit. Bug reports, physics corrections, documentation and code are all welcome.

## Before you start

- For anything larger than a small fix, open an issue first so we can agree the approach.
- **Engine bugs** and **physics questions** belong here.
- By contributing you agree that your work is released under this repository's licence (`LICENSE`, MIT).
- Write documentation, comments and messages in British English.

## Building and checking

You need Rust (pinned by `rust-toolchain.toml`, with rustfmt, Clippy and the wasm32 target), Python 3 with NumPy, SciPy and mpmath, and Node.

```sh
git clone --recurse-submodules <your fork>
tools/check_all.sh
```

`tools/check_all.sh` runs the Rust and JavaScript checks. CI also runs the oracle (`python3 oracle/oracle_check.py`) and the Python binding's tests (`crates/srkit-py/README.md`); run those too if your change touches them. Please run the checks before you open a pull request; CI runs them all again on the PR.

## Physics rules

These keep the numbers trustworthy, so reviews hold to them.

- **Golden vectors.** `crates/srkit-core/tests/golden/` is regenerated only on purpose (`python tools/golden_core.py`). Changing a golden vector is a breaking change: say so in the PR title and explain why the old value was wrong.
- **Oracle.** `oracle/oracle.csv` is the table of reference numbers. Every physics number in code, tests or docs is either derived in the PR or cited by its row ID (`SR-nn`, `DT-nn`); do not copy the number itself. A new row comes with its check in `oracle/oracle_check.py`, and a stated value is never edited to make a test pass (`oracle/README.md`).
- **Determinism.** Keep to pure-Rust `libm` and exact integer clocks, and never subtract two large coordinates (README, "Determinism").
- **Say what was checked.** In the PR, separate what you tested from what you argued but did not test.

## Pull requests

- Open pull requests against `main`. Keep each one to a single change; small PRs are reviewed faster.
- Fill in the PR template's checklist.
- CI must pass. The maintainer may ask for a derivation or a test before merging.

## Conduct and security

Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md). Report security problems privately, as [SECURITY.md](SECURITY.md) describes, not in a public issue.
