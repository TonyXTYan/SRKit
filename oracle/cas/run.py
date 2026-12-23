#!/usr/bin/env python3
"""Check the kit's formulas and code against SymPy derivations and mpmath numbers. See README.md.

    python3 oracle/cas/run.py                    build the probe, run every check
    python3 oracle/cas/run.py GRA KIN-3          only checks whose ID starts so
    python3 oracle/cas/run.py --count [MAP]      the count; MAP is lean/coverage.tsv, the Lean proofs', to set beside it

Needs sympy, mpmath and cargo. No Wolfram licence is used here, ever.
"""
import collections
import sys

import cas
import checks  # noqa: F401  (registers them)


def covered():
    """{function: set of routes}, functions as `crate/file.rs:name`."""
    out = collections.defaultdict(set)
    for c in cas.CHECKS:
        for f in c.sympy:
            out[f].add("sympy")
        for f in c.code:
            out[f].add("code")
    for id, (state, fns) in wolfram().items():
        c = next(c for c in cas.CHECKS if c.id == id)
        for f in (c.sympy or c.code) if fns == "*" else fns.split():
            if f not in c.sympy + c.code:
                raise ValueError(f"wolfram/STATUS.tsv: {id} has no {f}")
            out[f].add("wolfram, " + state)
    return out


def wolfram():
    """{check id: ('run' or 'written', functions)} from wolfram/STATUS.tsv."""
    rows = {}
    for line in open(cas.HERE / "wolfram" / "STATUS.tsv", encoding="utf-8"):
        if line.strip() and not line.startswith("#"):
            id, state, fns, *_ = line.rstrip("\n").split("\t")
            rows[id] = state, fns
    return rows


def count(path):
    cov = covered()
    print(f"{len(cas.CHECKS)} checks. Functions whose formula SymPy re-derives: "
          f"{sum('sympy' in v for v in cov.values())}; whose compiled code is compared: "
          f"{sum('code' in v for v in cov.values())}; with a Wolfram twin: "
          f"{sum(any(x.startswith('wolfram') for x in v) for v in cov.values())}, run for "
          f"{sum('wolfram, run' in v for v in cov.values())}.")
    if not path:
        return
    name = "SRKit" if (cas.HERE.parent.parent / "crates" / "srkit-core").exists() else "GRKit"
    lean, seen = {}, set()
    for line in open(path, encoding="utf-8"):
        c = line.rstrip("\n").split("\t")
        if c[0] == name:
            for f in c[2].split():
                f, _, n = f.strip("()").partition("*")          # brackets mark a private function
                lean.setdefault(f"{c[1]}:{f}", []).append((c[3], int(n or 1)))
    table = collections.defaultdict(collections.Counter)
    for f, rows in lean.items():
        r = cov.get(f, set())
        seen.add(f)
        for status, n in rows:
            table[status]["all"] += n
            for k, hit in (("sympy", "sympy" in r), ("code", "code" in r), ("sympy or code", bool(r)),
                           ("wolfram run", "wolfram, run" in r),
                           ("wolfram written", any(x.startswith("wolfram") for x in r))):
                table[status][k] += n * hit
    cols = ["all", "sympy", "code", "sympy or code", "wolfram written", "wolfram run"]
    print("\n| Lean status | " + " | ".join(cols) + " |\n|" + "---|" * (len(cols) + 1))
    for s in ("proved", "part", "open", "unsuited", "plumbing"):
        print(f"| {s} | " + " | ".join(str(table[s][c]) for c in cols) + " |")
    for f in sorted(set(cov) - seen):
        print("not in the map:", f)


def main(argv):
    if argv[:1] == ["--count"]:
        return count(argv[1] if len(argv) > 1 else None)
    cas.build_probe()
    res = cas.run(argv)
    bad = [i for i, r in res.items() if r[2]]
    print(f"\n{len(res)} checks, {sum(r[0] for r in res.values())} identities, {sum(r[1] for r in res.values())} "
          f"numbers, {len(bad)} failed{': ' + ' '.join(bad) if bad else ''}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
