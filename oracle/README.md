# The physics oracle

`oracle.csv` is the table of reference numbers for SRKit and for *The Special Relativity Game*: one row per quantity, with the value as stated in the game's design documents, its unit and a tolerance. Rows are named `SR-nn` (special relativity, optics, navigation, gravity and the engineering built on them) and `DT-nn` (deep time: cosmology, exact clocks, black holes). This folder is its home: a new row is added here, with its check.

Two independent things reproduce it:

- `oracle_check.py` computes every row from its formula with mpmath, NumPy and SciPy, and reports each as MATCH, ROUNDED, CITED, AMBIGUOUS or MISMATCH. It shares no code with the crates, and fails if a row has no check.

  ```sh
  python oracle/oracle_check.py        # needs numpy, scipy and mpmath
  ```

- The crates' `tests/oracle.rs` read the same file at build time and recompute their rows through the public API: `srkit-core` 92 rows (47, the first-person optics rows SR-123 to SR-130, the motion rows SR-131 to SR-140, the collision rows SR-141 to SR-144, the shot rows SR-145 to SR-151, SR-169 and SR-170, the Track rows SR-152 to SR-158 and the Ring rows SR-159 to SR-165 in tests of their own), `srkit-flrw` the cosmology rows, `srkit-gr` the gravity rows, `srkit-gravity` SR-166 to SR-168 (Mercury's perihelion advance from a 1PN N-body run; Laplace's energy gain under a retarded pull; the period of a binary boosted to 0.6c). The Python binding's tests do the same for the core's 47 rows in `tests/oracle.rs`. Rows that are game design (megastructures, power budgets) and the navigation rows (SR-74 to SR-79 and SR-88 to SR-110, which the Navigator's page quotes) belong to no crate yet and are left to `oracle_check.py`.

`scripts/` holds the four reference scripts that crate tests cite by name and reproduce to the digits the scripts print (`srkit-flrw/tests/scripts.rs`, `srkit-gr/tests/oracle.rs`). The game's repository keeps the scripts behind its design numbers (`tools/physics-checks/` there).

## Rules

- **Columns:** `id`, `group`, `quantity`, `stated`, `unit`, `tolerance` (relative; 0.01 means ±1%).
- **Citations:** a row whose `group` starts with `published-` (`published-places`, `published-dates`, `published-energy`) restates a literature value rather than deriving one. The check restates the source's number, with any unit conversion, and reports CITED when the row agrees with it (MISMATCH when it does not): it guards the transcription, not the physics, and the note names the source.
- A stated value carries at least three significant figures, so that it can meet a 1% tolerance.
- Constants are the official ones: exact `c`, the Julian year, CODATA `G`, the IAU nominal `GM☉`. The cosmology is Planck 2018 (`H0` = 67.4 km/s/Mpc, `Ω_m` = 0.315, flat).
- A stated value is never edited to make a test pass. A disagreement is settled by a derivation, and the row and both checks change together.
- IDs are never reused. The game's documents cite rows by ID.
