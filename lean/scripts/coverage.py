#!/usr/bin/env python3
"""Count how much of SRKit the proofs in lean/ cover, from lean/coverage.tsv, and check that map.

    python3 lean/scripts/coverage.py                   the count; every theorem and function named must exist; what
                                                       public functions the map does not have yet
    python3 lean/scripts/coverage.py --deps DIR        also looks up the theorems of other repositories, in the packages that
                                                       Lake put in DIR (lean/.lake/packages), or in a copy of physlib_Relativity

One row lists functions of one source file that share a status:
  proved     the mathematics the function computes is a theorem
  part       some of what it claims is
  open       it could be, and is not yet
  plumbing   constructors, accessors, conversions, drawing, parsing, bindings: nothing to prove
  unsuited   approximations, fits, preview or GPU code: tests are the right check
A function repeated in a file is written name*N. One in brackets is private: it is looked up, and not counted.
Coverage is proved / (proved + part + open). The bindings (`srkit-py`, `srkit-wasm`) and the shaders are not counted.
"""
import collections
import re
import sys
from pathlib import Path

LEAN = Path(__file__).resolve().parent.parent
KIT, STATUS = LEAN.parent, ("proved", "part", "open", "plumbing", "unsuited")
BINDINGS = {"srkit-py", "srkit-wasm"}


def theorems(folder):
    """Full names of the theorems and lemmas in the Lean files under `folder`."""
    out = set()
    for path in folder.rglob("*.lean"):
        ns = []
        for line in path.read_text(encoding="utf-8").splitlines():
            if m := re.match(r"(namespace|section)\s*(\S*)", line):
                ns.append(m[2] if m[1] == "namespace" else "")
            elif re.match(r"end\b", line) and ns:
                ns.pop()
            elif m := re.match(r"(?:@\[.*?\]\s*)?(?:protected |private |nonrec )*(?:theorem|lemma)\s+(\S+)", line):
                out.add(".".join(filter(None, [*ns, m[1]])))
    return out


def count(fns):
    """{name: how often}, once for the public functions of a row and once for the private ones."""
    out = collections.Counter(), collections.Counter()
    for f in fns.split():
        name, _, n = f.strip("()").partition("*")
        out[f[0] == "("][name] += int(n or 1)
    return out


def main():
    bad = []
    rows = []
    for i, line in enumerate((LEAN / "coverage.tsv").read_text(encoding="utf-8").splitlines(), 1):
        if line and not line.startswith("#"):
            cells = line.split("\t")
            if len(cells) != 6 or cells[3] not in STATUS:
                sys.exit(f"coverage.tsv:{i}: needs six cells and a known status")
            rows.append(cells[1:])

    known = {"": theorems(next(LEAN.glob("*Checks")))}
    if "--deps" in sys.argv:
        deps = Path(sys.argv[sys.argv.index("--deps") + 1])
        for tag, folder in (("srkit", "SRKitChecks"), ("physlib", "PhysLibRelativity")):
            if found := [p for p in deps.glob(f"**/{folder}") if p.is_dir() and ".lake" not in p.relative_to(deps).parts]:
                known[tag] = theorems(found[0])
    unseen = collections.Counter()
    for file, fns, status, thms, _ in rows:
        if status in ("proved", "part") and not thms:
            bad.append(f"no theorem named for {file} {fns}")
        for t in thms.split():
            tag, _, name = t.rpartition(":")
            if tag not in known:
                unseen[tag] += 1
                continue
            hits = [k for k in known[tag] if k == name or k.endswith("." + name)]
            if len(hits) != 1:
                bad.append(f"{t}, named for {file}: {len(hits)} theorems with that name")

    unmapped = []
    mapped = collections.defaultdict(lambda: (collections.Counter(), collections.Counter()))
    for file, fns, *_ in rows:
        for have, new in zip(mapped[file], count(fns)):
            have.update(new)
    for path in sorted((KIT / "crates").glob("*/src/**/*.rs")):
        file = str(path.relative_to(KIT / "crates")).replace("/src/", "/", 1)
        if file.split("/")[0] in BINDINGS:
            continue
        src = path.read_text(encoding="utf-8")
        public, private = mapped.pop(file, (collections.Counter(), collections.Counter()))
        real = collections.Counter(re.findall(r"^ *pub (?:const )?fn (\w+)", src, re.M))
        unmapped += [f"{file}: {f}" for f in real - public]
        bad += [f"{file}: no public function {f}, or not that many" for f in public - real]
        bad += [f"{file}: no function {f}" for f in private if not re.search(rf"\bfn {f}\b", src)]
    bad += [f"{file}: no such file" for file in mapped]

    total = collections.Counter()
    for _, fns, status, *_ in rows:
        total[status] += sum(count(fns)[0].values())
    n = sum(total[s] for s in STATUS[:3])
    print(", ".join(f"{total[s]} {s}" for s in STATUS) + f"; coverage {total['proved']}/{n} = {100 * total['proved'] / n:.0f}%")
    for tag, k in unseen.items():
        print(f"{k} mentions of theorems in {'SRKit' if tag == 'srkit' else 'physlib_Relativity'} not looked up; see --deps")
    if unmapped:                                          # no fault, or every new function would need its row at once
        print("not in the map yet: " + ", ".join(unmapped))
    print("\n".join(bad))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
