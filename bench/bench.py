"""The exact-clock steps in Python: built-in int, gmpy2.mpz (GMP), fractions.Fraction and mpmath.mpf at 120 digits.

    python3 -I bench.py        (needs gmpy2 and mpmath; writes results/python.json)

Same values as src/lib.rs (an epoch of 10^100 years in milliseconds, Proxima's distance). Method: timeit, best of
nine repeats, minus the same loop with an empty body, so the numbers are the operation and not the interpreter's
loop. Python itself adds tens of nanoseconds to any statement, so these are the floor for a Python engine.
"""
import json
import os
import platform
import sys
import timeit
from fractions import Fraction

import gmpy2
import mpmath

mpmath.mp.dps = 120
EPOCH = 31557600 * 10**103
LATER = EPOCH + 123456789
ARRIVAL = EPOCH + 134009375246
X, Y, Z = 40175000000000000, -3000000000, 77
C = 299792458


def make(kind):
    conv = {'int': int, 'gmpy2': gmpy2.mpz, 'fraction': Fraction, 'mpmath': mpmath.mpf}[kind]
    e, l, a, one = conv(EPOCH), conv(LATER), conv(ARRIVAL), conv(1)
    x, y, z, c, r2 = conv(X), conv(Y), conv(Z), conv(C), conv(10**6)

    def arrived(em, now):
        if now < em:
            return False
        lhs = (now - em) * c
        return lhs * lhs >= (x * x + y * y + z * z) * r2

    assert arrived(e, a) and not arrived(e, a - one), kind
    return {'e': e, 'l': l, 'a': a, 'one': one, 'arrived': arrived}


def ns(stmt, env, number=200_000):
    t = min(timeit.repeat(stmt, globals=env, number=number, repeat=9))
    empty = min(timeit.repeat('e', globals=env, number=number, repeat=9))
    return max(t - empty, 0.0) * 1e9 / number


results = {}
for kind in ['int', 'gmpy2', 'fraction', 'mpmath']:
    env = make(kind)
    # add: a new time one tick later (the old one kept, as a stored clock does)
    for op, stmt in [('add', 'e + one'), ('sub', 'l - e'), ('cmp', 'l > e'), ('arrived', 'arrived(e, a)')]:
        v = ns(stmt, env, 50_000 if kind in ('fraction', 'mpmath') else 200_000)
        results[f'{op}/{kind}'] = round(v, 3)
        print(f'python {op}/{kind:<10}{v:10.2f} ns')

os.makedirs(os.path.join(os.path.dirname(__file__) or '.', 'results'), exist_ok=True)
with open(os.path.join(os.path.dirname(__file__) or '.', 'results', 'python.json'), 'w') as f:
    json.dump({'target': 'python', 'python': sys.version.split()[0], 'gmpy2': gmpy2.version(), 'mpmath': mpmath.__version__,
               'machine': platform.processor() or platform.machine(), 'ns_per_op': results}, f, indent=2)
    f.write('\n')
