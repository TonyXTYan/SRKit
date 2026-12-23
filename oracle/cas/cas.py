"""The small harness behind run.py: a registry of checks, the probe, and the count.

A check derives something and then, where it can, asks the kit's own compiled code for the same number.

    @check("ELL-1", "title", sympy="crate/file.rs:function ...", code="crate/file.rs:function ...")
    def _(t):
        t.zero("name", expression)                 # an identity: SymPy must reduce the expression to 0
        t.near("name", got, want, tol)             # the kit's number against a high-precision one
        t.true("name", condition)                  # anything else that must hold

`sympy=` names the functions whose formula is re-derived, `code=` those whose compiled output is compared.
"""
import dataclasses
import multiprocessing as mpr
import random
import subprocess
import time
import traceback
from pathlib import Path

import mpmath as mp
import sympy as sp

HERE = Path(__file__).resolve().parent
PROBE = next((HERE / "probe").glob("Cargo.toml")).parent
DPS = 40


@dataclasses.dataclass
class Check:
    id: str
    title: str
    sympy: tuple
    code: tuple
    run: object


CHECKS = []


def check(id, title, sympy="", code=""):
    def add(fn):
        if any(c.id == id for c in CHECKS):
            raise ValueError(f"two checks called {id}")
        CHECKS.append(Check(id, title, tuple(sympy.split()), tuple(code.split()), fn))
        return fn
    return add


def build_probe():
    subprocess.run(["cargo", "build", "--release", "--quiet"], cwd=PROBE, check=True)


def _binary():
    name = next(l.split('"')[1] for l in open(PROBE / "Cargo.toml") if l.startswith("name"))
    return PROBE / "target" / "release" / name


def kit(name, rows):
    """Call the kit's function `name` once per row. Floats go over exactly; each result is a list of words."""
    text = "\n".join(" ".join([name] + [repr(float(v)) if isinstance(v, float) else str(v) for v in r]) for r in rows)
    out = subprocess.run([str(_binary())], input=text + "\n", capture_output=True, text=True, check=True).stdout
    lines = out.splitlines()
    if len(lines) != len(rows):
        raise RuntimeError(f"{name}: {len(lines)} answers to {len(rows)} calls")
    return [l.split() for l in lines]


def kitf(name, rows):
    """`kit`, as floats."""
    return [[float(v) for v in r] for r in kit(name, rows)]


class T:
    """What one check found."""

    def __init__(self, id):
        self.id, self.identities, self.numbers, self.fails = id, 0, 0, []
        self.worst, self.where, self.notes = 0.0, "", []
        self.rng = random.Random(f"{id} 2026-12-23")
        self.kit_used = False

    def zero(self, name, expr):
        self.identities += 1
        e = sp.sympify(expr)
        for f in (sp.expand, sp.cancel, sp.factor, sp.simplify):
            if e == 0:
                return
            e = f(e)
        if e != 0:
            self.fails.append(f"{name}: does not reduce to 0: {str(e)[:200]}")

    def near(self, name, got, want, tol, scale=None):
        """|got − want| ≤ tol · scale; `scale` defaults to |want| (relative), and a zero `want` needs a scale."""
        self.numbers += 1
        tol = float(tol)
        s = abs(want) if scale is None else scale
        if s == 0:
            s = mp.mpf(1)
        err = float(abs(mp.mpf(got) - want) / s) if mp.isfinite(got) else float("inf")
        if err / tol > self.worst:
            self.worst, self.where = err / tol, f"{name}: {err:.1e} (allowed {tol:.0e})"
        if not err <= tol:
            self.fails.append(f"{name}: got {got}, want {mp.nstr(want, 20)}, error {err:.2e} above {tol:.0e}")

    def true(self, name, cond):
        self.numbers += 1
        if not cond:
            self.fails.append(name)

    def note(self, text):
        self.notes.append(text)


def _one(i):
    c, t0 = CHECKS[i], time.time()
    mp.mp.dps = DPS
    t = T(c.id)
    try:
        c.run(t)
    except Exception:
        t.fails.append(traceback.format_exc(limit=-3))
    return i, t.identities, t.numbers, t.fails, t.where, t.notes, time.time() - t0


def run(only=None, jobs=None):
    """Run the checks in parallel. Returns {id: (identities, numbers, fails, worst, notes, seconds)}."""
    todo = [i for i, c in enumerate(CHECKS) if not only or any(c.id.startswith(o) for o in only)]
    res = {}
    with mpr.get_context("fork").Pool(jobs) as pool:
        for i, *r in pool.imap_unordered(_one, todo, chunksize=1):
            res[CHECKS[i].id] = r
            bad = r[2]
            print(f"{'FAIL' if bad else 'ok  '} {CHECKS[i].id:8} {CHECKS[i].title}: {r[0]} identities, {r[1]} numbers"
                  f"{'; closest to its limit ' + r[3] if r[3] else ''} [{r[5]:.0f} s]", flush=True)
            for b in bad[:5]:
                print("      " + b.replace("\n", "\n      "))
            if len(bad) > 5:
                print(f"      and {len(bad) - 5} more")
            for n in r[4]:
                print("      note: " + n)
    return res


# ---- helpers shared by the checks ----

def logu(rng, lo, hi):
    """Log-uniform in 10^lo .. 10^hi."""
    return float(10 ** rng.uniform(lo, hi))

