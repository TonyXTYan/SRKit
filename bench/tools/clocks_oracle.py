"""Check round 17's test vectors (SRKit's own exact answers) against Python's unbounded integers.

    python3 -I bench/tools/clocks_oracle.py clocks.bin

The vector file (written by `srkit-clocks vectors`, format in bench/src/clockvec.rs) holds inputs as 32-bit limbs and
the code SRKit gave for each: the causal order of `t - e` against `dx` (0 spacelike, 1 null, 2 timelike) plus 4 if
the light has arrived, or 8 if `receiver - source` leaves i128. This recomputes every code from the definition,

    order   = sign((c g |t - e|)^2 - f^2 (dx^2 + dy^2 + dz^2))
    arrived = t >= e and order >= 0

with no bound on the integers, so it shares nothing with SRKit's 64-bit limbs or the GPU's 32-bit ones.
Exits non-zero on any difference.
"""
import struct
import sys


def main(path):
    data = open(path, "rb").read()
    words = struct.unpack(f"<{len(data) // 4}I", data)
    pos = 0

    def take(k):
        nonlocal pos
        out = words[pos:pos + k]
        pos += k
        return out

    def num(limbs):
        return sum(w << (32 * i) for i, w in enumerate(limbs))

    def signed(limbs):
        v = num(limbs)
        return v - (1 << 128) if v >> 127 else v

    magic, version, nsets = take(3)
    assert magic == int.from_bytes(b"SRCK", "little") and version == 1, "not a version-1 vector file"
    lo, hi = -(1 << 127), (1 << 127) - 1
    items = bad = 0
    for _ in range(nsets):
        kind, l, f0, f1, s0, s1, n = take(7)
        f, speed = num((f0, f1)), num((s0, s1))
        if kind == 1:
            t = num(take(l))
            rx = [signed(take(4)) for _ in range(3)]
        stride = 2 * l + 12 if kind == 0 else l + 12
        rows = [take(stride) for _ in range(n)]
        codes = take(n)
        for row, code in zip(rows, codes):
            e = num(row[:l])
            if kind == 0:
                t_ = num(row[l:2 * l])
                dx = [signed(row[2 * l + 4 * k:2 * l + 4 * k + 4]) for k in range(3)]
                want = decide(e, t_, dx, f, speed)
            else:
                src = [signed(row[l + 4 * k:l + 4 * k + 4]) for k in range(3)]
                dx = [r - s for r, s in zip(rx, src)]
                want = 8 if any(not lo <= d <= hi for d in dx) else decide(e, t, dx, f, speed)
            items += 1
            if want != code:
                bad += 1
                if bad <= 10:
                    print(f"FAIL kind {kind} width {32 * l}: SRKit {code}, exact {want}", file=sys.stderr)
    print(f"{nsets} sets, {items} items checked against unbounded integers: {bad} differ")
    sys.exit(1 if bad else 0)


def decide(e, t, dx, f, speed):
    lhs = (speed * abs(t - e)) ** 2
    rhs = f * f * sum(d * d for d in dx)
    order = (lhs > rhs) - (lhs < rhs) + 1
    return order | (4 if t >= e and order >= 1 else 0)


if __name__ == "__main__":
    main(sys.argv[1])
