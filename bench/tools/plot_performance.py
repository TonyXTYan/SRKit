#!/usr/bin/env python3
"""The performance charts of docs/performance.md, as static SVG, from the recorded benchmark numbers.

    python3 -I bench/tools/plot_performance.py        # from the repository root; writes docs/img/perf/*.svg

Only measured numbers are plotted. Each chart says on its face what was measured, on which machine and browser, on
which day, and which file holds the numbers:

- bench/results/scale/summary.md (the scaling runs; written from the raw files beside it by summarise_scale.py);
- bench/results/charts/*.csv (figures copied from the round write-ups in bench/BATCH.md, each row naming its round;
  the raw files are in bench/results/round*/).

The SVGs carry their own light and dark colours (prefers-color-scheme), so they read on either page theme. No
plotting library: the script only needs Python 3.
"""
import csv
import math
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "docs" / "img" / "perf"
RES = ROOT / "bench" / "results"

# the first three slots of a colour-blind-checked categorical palette, light and dark steps
LIGHT = ["#257de0", "#f47230", "#00b894"]
DARK = ["#338ced", "#e76624", "#00a888"]
W, H = 760, 420
L, R, T, B = 78, 210, 82, 92  # plot margins: room for end labels on the right and the source line below


def colours(t1, t2, grid, axis, slots) -> str:
    # plain class rules, no CSS variables, so that any SVG renderer gets the colours right
    s = [f"text{{fill:{t1}}}.st,.ax,.src{{fill:{t2}}}.grid{{stroke:{grid}}}.axis{{stroke:{axis}}}.budget{{stroke:{t2}}}"]
    s += [f".f{i}{{fill:{c}}}.l{i}{{stroke:{c}}}" for i, c in enumerate(slots)]
    return "".join(s)


def style() -> str:
    return "".join(
        [
            "text{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif}",
            ".t{font-size:16px;font-weight:600}.st{font-size:12.5px}.ax{font-size:12px}",
            ".lab{font-size:12.5px;font-weight:600}.src{font-size:11px}.val{font-size:12px}",
            ".grid,.axis{stroke-width:1}.budget{stroke-width:1.5;stroke-dasharray:5 4}",
            colours("#191919", "#5c5c5c", "#e3e3e3", "#9a9a9a", LIGHT),
            "@media (prefers-color-scheme: dark){",
            colours("#efefef", "#a8a8a8", "#383838", "#6b6b6b", DARK),
            "}",
        ]
    )


def esc(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def frame(title: str, subtitle: str, source: str, body: list[str], desc: str, H: int = H) -> str:
    return "\n".join(
        [
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" '
            f'aria-labelledby="t d">',
            f'<title id="t">{esc(title)}</title><desc id="d">{esc(desc)}</desc>',
            f"<style>{style()}</style>",
            f'<text class="t" x="16" y="26">{esc(title)}</text>',
            f'<text class="st" x="16" y="46">{esc(subtitle)}</text>',
            *body,
            f'<text class="src" x="16" y="{H - 14}">{esc(source)}</text>',
            "</svg>\n",
        ]
    )


def sup(e: int) -> str:
    return "10" + "".join("⁰¹²³⁴⁵⁶⁷⁸⁹"[int(c)] if c.isdigit() else "⁻" for c in str(e))


def ms_label(v: float) -> str:
    if v >= 1000:
        return f"{v / 1000:g} s"
    if v >= 1:
        return f"{v:g} ms"
    return f"{v * 1000:g} µs"


def loglog(title, subtitle, source, desc, series, xlab, ylab, budget=None, fails=()):
    """series: [(name, [(x, y)], slot)]; log x and log y; direct labels at each line's end, no legend."""
    xs = [x for _, pts, _ in series for x, _ in pts]
    ys = [y for _, pts, _ in series for _, y in pts] + ([budget] if budget else [])
    x0, x1 = math.floor(math.log10(min(xs))), math.ceil(math.log10(max(xs)))
    y0, y1 = math.floor(math.log10(min(ys))), math.ceil(math.log10(max(ys)))
    pw, ph = W - L - R, H - T - B
    X = lambda x: L + (math.log10(x) - x0) / (x1 - x0) * pw
    Y = lambda y: T + ph - (math.log10(y) - y0) / (y1 - y0) * ph
    b = []
    for e in range(y0, y1 + 1):
        b.append(f'<line class="grid" x1="{L}" x2="{L + pw}" y1="{Y(10**e):.1f}" y2="{Y(10**e):.1f}"/>')
        b.append(f'<text class="ax" x="{L - 8}" y="{Y(10**e) + 4:.1f}" text-anchor="end">{ms_label(10.0**e)}</text>')
    for e in range(x0, x1 + 1):
        b.append(f'<text class="ax" x="{X(10**e):.1f}" y="{T + ph + 18}" text-anchor="middle">{sup(e)}</text>')
    b.append(f'<line class="axis" x1="{L}" x2="{L + pw}" y1="{T + ph}" y2="{T + ph}"/>')
    b.append(f'<text class="ax" x="{L + pw / 2:.0f}" y="{T + ph + 38}" text-anchor="middle">{esc(xlab)}</text>')
    b.append(f'<text class="ax" x="16" y="{T - 8}">{esc(ylab)}</text>')
    if budget:
        b.append(f'<line class="budget" x1="{L}" x2="{L + pw}" y1="{Y(budget):.1f}" y2="{Y(budget):.1f}"/>')
        b.append(f'<text class="ax" x="{L + 6}" y="{Y(budget) + 15:.1f}">120 Hz frame, 8.3 ms</text>')
    ends = []
    for name, pts, slot in series:
        d = " ".join(f"{'M' if i == 0 else 'L'}{X(x):.1f},{Y(y):.1f}" for i, (x, y) in enumerate(pts))
        b.append(f'<path d="{d}" fill="none" class="l{slot}" stroke-width="2" stroke-linejoin="round"/>')
        for x, y in pts:
            b.append(f'<circle cx="{X(x):.1f}" cy="{Y(y):.1f}" r="4" class="f{slot}"/>')
        ends.append([Y(pts[-1][1]), name, slot, X(pts[-1][0])])
    for x, y, slot in fails:  # a measured step that missed the frame: ring the point
        b.append(f'<circle cx="{X(x):.1f}" cy="{Y(y):.1f}" r="8" fill="none" class="l{slot}" stroke-width="2"/>')
    # end labels, spread so they do not overlap
    ends.sort()
    for i in range(1, len(ends)):
        ends[i][0] = max(ends[i][0], ends[i - 1][0] + 16)
    for y, name, slot, xe in ends:
        b.append(f'<rect x="{L + pw + 6}" y="{y - 9:.1f}" width="10" height="10" rx="2" class="f{slot}"/>')
        b.append(f'<text class="lab" x="{L + pw + 20}" y="{y:.1f}">{esc(name)}</text>')
    return frame(title, subtitle, source, b, desc)


def bars(title, subtitle, source, desc, rows, unit, budget=None, budget_label=""):
    """rows: [(label, value, note)], one series, horizontal bars from zero, each value written at its end."""
    lw = 250
    pw = W - lw - 120
    top = T + 6
    bh, gap = 26, 14
    vmax = max([v for _, v, _ in rows] + ([budget] if budget else []))
    X = lambda v: lw + v / vmax * pw
    b = []
    for i, (lab, v, note) in enumerate(rows):
        y = top + i * (bh + gap)
        b.append(f'<text class="val" x="{lw - 10}" y="{y + bh / 2 + 4}" text-anchor="end">{esc(lab)}</text>')
        w = max(X(v) - lw, 2)
        b.append(f'<path d="M{lw},{y} h{w - 4:.1f} a4,4 0 0 1 4,4 v{bh - 8} a4,4 0 0 1 -4,4 h{-(w - 4):.1f} z" class="f0"/>')
        txt = f"{v:g} {unit}" + (f" · {note}" if note else "")
        b.append(f'<text class="val" x="{X(v) + 6:.1f}" y="{y + bh / 2 + 4}">{esc(txt)}</text>')
    yb = top + len(rows) * (bh + gap) - gap
    b.append(f'<line class="axis" x1="{lw}" x2="{lw}" y1="{top - 4}" y2="{yb + 4}"/>')
    if budget:
        b.append(f'<line class="budget" x1="{X(budget):.1f}" x2="{X(budget):.1f}" y1="{top - 6}" y2="{yb + 6}"/>')
        b.append(f'<text class="ax" x="{X(budget):.1f}" y="{yb + 22}" text-anchor="middle">{esc(budget_label)}</text>')
    return frame(title, subtitle, source, b, desc, H=int(yb + 70))


def summary_table(heading: str) -> dict[str, list[float]]:
    """ms per pass by path, from a table of bench/results/scale/summary.md."""
    text = (RES / "scale" / "summary.md").read_text(encoding="utf-8")
    block = text.split(heading, 1)[1].split("####", 1)[0]
    rows = {}
    for line in block.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) == 7 and re.match(r"^[0-9.e+-]+ \(", cells[1] or ""):
            rows[cells[0]] = [float(c.split(" ")[0]) for c in cells[1:]]
    return rows


def csv_rows(name: str) -> list[dict]:
    with open(RES / "charts" / name, encoding="utf-8") as f:
        return [r for r in csv.DictReader(f) if not r[next(iter(r))].startswith("#")]


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    sizes = [10, 100, 1_000, 10_000, 100_000, 1_000_000]

    # 1. aberration and Doppler of stars: one call each, batched with SIMD on one core, the GPU
    t = summary_table("#### Aberration and Doppler (per star)")
    pick = [
        ("One call each (native)", "native scalar", 1),
        ("Batch, f32 SIMD (wasm)", "wasm simd128 chrome soa32", 0),
        ("GPU kernel (WebGPU)", "WebGPU chrome kernel", 2),
    ]
    series = [(name, list(zip(sizes, t[key])), slot) for name, key, slot in pick]
    (OUT / "aberration-scaling.svg").write_text(
        loglog(
            "Aberration and Doppler of n stars, one pass",
            "Measured. Apple M5 Max, macOS 27.2; wasm and WebGPU in Chrome 159. 16 Dec 2026.",
            "Source: bench/results/scale/summary.md (rows native scalar, wasm simd128 chrome soa32, WebGPU chrome kernel)",
            "Log-log line chart of milliseconds per pass against the number of stars, for three paths.",
            series,
            "stars",
            "time per pass (one core for the CPU paths)",
            budget=8.33,
        ),
        encoding="utf-8",
    )

    # 2. a whole gravity step at 10^6 bodies on the GPU
    rows = csv_rows("gravity-frame.csv")
    (OUT / "gravity-frame.svg").write_text(
        bars(
            "A whole gravity step for 10⁶ bodies on the GPU",
            "Measured. Tree build, quadrupole forces at θ 0.8, move. Apple M5 Max, macOS 27.2. 16 Dec 2026 (round 10).",
            "Source: bench/results/charts/gravity-frame.csv, from bench/BATCH.md round 10 (raw: bench/results/round10/)",
            "Horizontal bars of milliseconds per step for Metal, Chrome and Safari on a uniform cluster, and Metal on a dense cluster, against the 8.3 ms frame.",
            [(r["setup"], float(r["ms"]), "") for r in rows],
            "ms",
            budget=8.33,
            budget_label="120 Hz frame, 8.3 ms",
        ),
        encoding="utf-8",
    )

    # 3. drawing many points: in the view's pass, or their own
    rows = csv_rows("crowd-chrome.csv")
    by = {}
    for r in rows:
        by.setdefault(r["drawing"], []).append((int(r["bodies"]), float(r["gpu_ms"]), r["kept_up"] == "yes"))
    names = [
        ("own pass", "Own pass", 0),
        ("view pass, HDR off", "Same pass, HDR off", 2),
        ("view pass, HDR on", "Same pass, HDR on", 1),
    ]
    series = [(label, [(n, ms) for n, ms, _ in by[key]], slot) for key, label, slot in names]
    fails = [(n, ms, slot) for key, _, slot in names for n, ms, ok in by[key] if not ok]
    (OUT / "points-pass.svg").write_text(
        loglog(
            "Drawing n points: in the view's render pass, or their own",
            "Measured. Chrome 159 on an Apple M5 Max, macOS 27.2. 16 Dec 2026. Ringed: missed 120 fps.",
            "Source: bench/results/charts/crowd-chrome.csv (a first-person demo built on SRKit; one run per step)",
            "Log-log line chart of GPU milliseconds a frame against the number of points, for points drawn in their own pass and in the view's pass with and without HDR.",
            series,
            "points drawn",
            "GPU time a frame",
            budget=8.33,
            fails=fails,
        ),
        encoding="utf-8",
    )

    # 4. the f64 force loop: SRKit's scalar loop, the bit-identical SIMD kernel, the reordered one
    rows = csv_rows("simd-exact-xeon.csv")
    (OUT / "simd-exact.svg").write_text(
        bars(
            "Newtonian forces in f64, one core, 4,000 bodies",
            "Measured. Nanoseconds per pair. Intel Xeon 2.1 GHz (cloud), SSE2, native. 16 Dec 2026 (round 17).",
            "Source: bench/results/charts/simd-exact-xeon.csv (bench/examples/time_exact.rs; bits: bench/tests/bitwise.rs)",
            "Horizontal bars of nanoseconds per pair for SRKit's scalar loop, the bit-identical SIMD kernel and the reordered SIMD kernel.",
            [(r["path"], float(r["ns_per_pair"]), r["bits"]) for r in rows],
            "ns",
        ),
        encoding="utf-8",
    )
    print(f"charts written to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
