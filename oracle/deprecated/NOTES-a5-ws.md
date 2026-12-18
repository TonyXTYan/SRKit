> DEPRECATED 2026-12-18: superseded by oracle/README.md — branch notes from 7 Dec; `claude/a5-ws-oracle` is merged into main, its rules (CITED, `published-*`) are in the README, and the counts below are from a 228-row table (274 rows now).

# Oracle, alpha 5 side lane (WS): notes

Branch `claude/a5-ws-oracle`, started from `gemini/oracle-4-1-c` (2edc8bc). That branch is one commit on top of `main` (85b3caf) and is the only one with rows SR-111 to SR-122 and DT-39 to DT-106, so this branch fast-forwards from it and merges into `main` cleanly. The fix is commit 431de89; this note is the commit after it.

## What was wrong

**DT-41 crash.** `last_contact_p` called `mp.findroot(..., solver='anderson')` on `chi_p`, which wrapped `mp.quad` in `float()`. At `mp.dps = 60` the residual can never drop below about 1e-16 relative, while `findroot` checks it against a tolerance near 1e-64, so it raised `ValueError` at the first such row (DT-41) and printed nothing. No row from DT-41 on had ever been reproduced as committed.

**DT-44 and DT-45 (+11%, +9.5%).** With `verify=False` the same solver (a secant method with no bracket) returned points that were not roots. For Coma it stopped at a = 83.4 (residual −35%) instead of 54.01, and at a = 36.7 (residual −26%) instead of 27.01. M87 happened to converge, which is why only the Coma rows showed. **The stated values were right; the check was wrong.** No stated value changed.

Derivation (flat matter + Λ, Planck 2018: H0 = 67.4 km/s/Mpc, Ω_m = 0.315, distances comoving in ly, u = 1/a):

- conformal distance left from scale factor a: η_∞ − η(a) = ∫₀^{1/a} du / (H0 √(Ω_m u³ + Ω_Λ)) = (x/√Ω_Λ) ₂F₁(1/3, 1/2; 4/3; −(Ω_m/Ω_Λ) x³) / H0, x = 1/a
- last send (DT-41, DT-44): η_∞ − η(t) = d. Last send to be answered (DT-42, DT-45): η_∞ − η(t) = 2d, reply sent on arrival
- light sent today arrives (DT-43, DT-46): ∫_{1/a}^{1} du / (H0 √(…)) = d
- t(a) = asinh((a/a_eq)^{3/2}) / (1.5 H_Λ), a_eq = (Ω_m/Ω_Λ)^{1/3}; all rows are t − age, age = 13.796 Gyr

| row | stated | computed now | a at the root | alpha 4.1 printed |
|---|---|---|---|---|
| DT-44 Coma last send | 6.877e10 yr | 6.8767e10 | 54.01 | +11% |
| DT-45 Coma last answered | 5.662e10 yr | 5.6617e10 | 27.01 | +9.5% |

Three routes agree: mpmath ₂F₁ at 60 digits with a bracketing root finder (the check), SciPy `quad` + `brentq` in double precision (asserted inside the check to 1e-9), and srkit-flrw's own `last_contact_time`, `last_reply_time`, `light_arrival_time` (new test `planck_2018_horizon_rows_of_the_oracle` in `crates/srkit-flrw/tests/oracle.rs`, DT-39 to DT-47, all within 0.01%).

DT-55 to DT-58 (Last Light, Coma) also used the wrong freeze scale factor but stayed inside their 1% tolerance (the error enters through a logarithm); they now agree to 0.01%.

## What changed

- `oracle_check.py`: closed-form comoving distance (asserted against `mp.quad` to 1e-40); roots by `mp.findroot(solver='illinois')` with a checked bracket; SciPy cross-check of DT-41 to DT-46; derivation and the alpha 4.1 failure in the notes of DT-41 to DT-46.
- **CITED status.** A row whose `group` starts with `published-` reports CITED instead of MATCH. The check still restates the source's number and any unit conversion (pc to ly, distance modulus, Gyr differences) and reports MISMATCH if the stated value disagrees, so it guards transcription, not physics. 36 rows: DT-72 to DT-106 (groups `published-places`, `published-dates`) and SR-122. A cited row cannot be given an explicit status by the check.
- `oracle.csv`: SR-122's group `energy` → `published-energy` (it restates the Energy Institute's ~620 EJ/yr). No stated value, tolerance or ID changed; the CSV keeps its six columns, so no reader needs to change.
- `oracle/README.md`: CITED and the `published-*` rule.
- Golden vectors: unchanged. Public API: unchanged.

## Oracle summary

```
summary: {'MATCH': 188, 'AMBIGUOUS': 4, 'CITED': 36}
unique rows checked: 228 / 228
```

MATCH 188 / CITED 36 / AMBIGUOUS 4 (SR-64, SR-65, DT-21, DT-22: the old naive-Hawking rows) / ROUNDED 0 / MISMATCH 0.

Green on this branch: `cargo test --workspace --locked`, `cargo clippy --workspace --all-targets --locked -- -D warnings`, `cargo fmt --all -- --check`, `python3 -I tools/build_js.py` + `node --expose-gc tools/test_js.js` (1089 checks), `python3 oracle/oracle_check.py` (exit 0). The Python binding's pytest suite was not run.

## For the game repository

Move the SRKit submodule to the head of `claude/a5-ws-oracle`: the commit that adds this file (`git log -1 --format=%H -- oracle/NOTES-a5-ws.md`), after the game's freeze. Documents that cite DT-44 and DT-45 need no change: their numbers stand.
