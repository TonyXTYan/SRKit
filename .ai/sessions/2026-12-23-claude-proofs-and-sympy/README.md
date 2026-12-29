# Lean proofs move in, and SymPy checks

23 December 2026. Commits 35350ac, 87d1337 and ff6ec91; the SymPy part came with [pull request 2](https://github.com/TonyXTYan/SRKit/pull/2).

- **Lean.** The proofs about the kit's algorithms moved from `physlib_Relativity` to `lean/`, with the bridge that compares them with the compiled code. Coverage was mapped for every public function in `coverage.tsv`.
- **SymPy.** `oracle/cas/` derives the kit's formulas again and compares the compiled code. Optional Wolfram twins repeat the checks; nothing rests on them.
- **Found:** the bouncing search (Lean) and a comment with a wrong formula (SymPy).
- The rules: [proofs and second routes](../../memory/results/2026-12-23-proofs-and-second-routes.md).
