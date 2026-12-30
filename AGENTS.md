# AGENTS.md

For AI agents that change SRKit. The [README](README.md) says what SRKit is, what each crate does, how it is checked and where things are. This file adds what an agent needs to work here safely.

## What belongs here

SRKit is flat spacetime: special relativity from closed forms, in Rust, with JavaScript (WebAssembly) and Python bindings. It depends on no application. Those that use it pin a commit, so a change to the engine is a commit here first, and then a new pin there.

- **Curved spacetime belongs in [GRKit](https://github.com/TonyXTYan/GRKit).** `srkit-gravity` is a gravity patch on special relativity: never call it general relativity. `srkit-gr` has closed-form scalars only.
- **The labs' kit is [QMKit](https://github.com/TonyXTYan/QMKit)'s.** Change those files only through `labs/tools/from_qmkit.mjs`, which records what differs.
- **What SRKit says about itself is in [`kit.json`](kit.json),** and in no other place: its words, its numbers, and the title, area, level, tags and related labs of each lab. Its front page is made from that, and so is the page of all kits, https://tonyxtyan.github.io/PhysicsKits/, which takes it from `main`. The look, `labs/tools/pages/`, is changed on the branch `labs-shared` of TonyXTYan.github.io.
- **General Lean results belong in [physlib_Relativity](https://github.com/TonyXTYan/physlib_Relativity).** `lean/` here is about SRKit's own algorithms, and GRKit's proofs import it.

- **Big files belong on the branch [`assets-only`](https://github.com/TonyXTYan/SRKit/tree/assets-only),** never on `main` or `claude/dev`: films, pictures, screenshots and the results of long runs. It has a root of its own, and `assets-only.lock` names the commit of it that the site takes ([the steps](site/README.md#to-change-one)). Put the results of a run in `<topic>/<run>/` there, with a report, checksums and how to reproduce them, and link to them from here. Code and the reference values that tests read stay with the source. Only ever add commits to that branch: never merge or rewrite it.

## Physics and numbers

- Back every number with a derivation or a check. Mark a claim that was argued but not tested as inferred.
- Reference values live in one table, `oracle/oracle.csv`. Cite a row by its ID instead of copying the number. Never edit a stated value to make a test pass, and never reuse an ID ([rules](oracle/README.md#rules)).
- Golden vectors change only on purpose, because a changed one is a breaking change.
- Keep results deterministic: pure-Rust `libm`, no fast-math, and causal decisions in exact integers. Don't form a small difference by subtracting two nearly equal numbers.
- A change to a formula proved in `lean/` means a change in `lean/bridge/` and in the Lean file as well. A new public function needs a row in `lean/coverage.tsv`.

## Checks

```sh
tools/check_all.sh                    # format, lint, tests, the JavaScript build and its tests, the labs, the API reference
python3 oracle/oracle_check.py        # every row of the oracle; needs numpy, scipy and mpmath
python3 lean/bridge/compare.py        # the code against the formulas proved in lean/; needs mpmath
python3 lean/scripts/coverage.py      # the proofs' coverage map against the source
tools/build_labs.sh --serve           # the labs, to look at
```

The Python binding is a workspace of its own: [`crates/srkit-py/README.md`](crates/srkit-py/README.md).

## Branches

- `main` is Tony's, and a merge to it that touches the site, the labs, the docs, the crates or `js/` publishes the site. Don't push or merge to it until he says so.
- Work on a dated topic branch, `claude/<topic>-<yyyy-mm-dd>`, off `claude/dev`, and open a pull request into `claude/dev`. From there it goes to `main` by a pull request.
- Commit only on your own branch, in your own clone or worktree.
- Before you merge another agent's branch, review it and say what it changes, whether it worked and what was left out.

## Working and writing

- Keep edits small and to the point, and keep public interfaces unless the task needs them changed. Add or update tests with every change of behaviour.
- If an instruction is ambiguous and a wrong guess would be hard to undo, ask Tony first.
- Write docs, comments and other text in British English.

## Records

`.ai/` holds the agents' records. Lasting documentation goes in the READMEs or `docs/`, not there.

- **Start** with `.ai/memory/MEMORY.md`, the index, and open only the files that the task needs.
- **Settled decisions** go in `.ai/memory/results/<yyyy-mm-dd>-<topic>.md`: front matter with `date` and `status: settled`, a one-line summary, then the decision and its reason. Record one only when Tony asks for it or accepts it, and add its line to the index.
- **Open ones**, built or not, go in `.ai/memory/project_<topic>.md` until he decides.
- **Superseded ones** move to `.ai/memory/deprecated/`, with `> DEPRECATED <yyyy-mm-dd>: superseded by results/<new-file>.md — <reason>` at the top. Never delete them.
- **Session notes** worth keeping go in `.ai/sessions/<yyyy-mm-dd>-<tool>-<topic>/`.
- **All of it is public.** Name no private repository or project, no path on anyone's computer and no unpublished data, in notes and in commit messages.
