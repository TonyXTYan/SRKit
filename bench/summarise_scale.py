"""Tables for BATCH.md round 6 from results/scale/: time per pass and per item, by path and size.

    python3 -I summarise_scale.py > results/scale/summary.md
"""
import glob, json, os

os.chdir(os.path.dirname(os.path.abspath(__file__)))
SIZES = [10, 100, 1000, 10000, 100000, 1000000]
rows = {}  # (workload, path) -> {n: (ms, ns)}
notes = {}


def put(wl, path, n, ms, ns):
    rows.setdefault((wl, path), {})[n] = (ms, ns)


def jl(p):
    return [json.loads(l) for l in open(p) if l.strip()] if os.path.exists(p) else []


for r in jl("results/scale/native.jsonl"):
    wl, path = r["case"].split("/")
    if "ms_per_pass" in r:
        put(wl, "native " + path, r["n"], r["ms_per_pass"], r["ns_per_item"])
    else:
        notes.setdefault((wl, "native " + path), r.get("skipped") or "stopped")
for r in jl("results/scale/numpy.jsonl"):
    if "case" in r and "ms_per_pass" in r:
        wl, path = r["case"].split("/")
        put(wl, path.replace("_", " "), r["n"], r["ms_per_pass"], r["ns_per_item"])
for r in jl("results/scale/metal.jsonl"):
    if "kernel_ms" in r and "item" in r:
        items = r["n"] * (r["n"] - 1) / 2 if r["workload"] == "nb" else r["n"]
        k = r.get("kernel_steady_ms", r["kernel_ms"])  # steady state where measured (ab, vx), else one pass
        put(r["workload"], "Metal f32 kernel", r["n"], k, k * 1e6 / items)
        if "kernel_steady_ms" in r:
            put(r["workload"], "Metal f32 one dispatch", r["n"], r["kernel_ms"], r["kernel_ms"] * 1e6 / items)
        put(r["workload"], "Metal f32 with upload+read", r["n"], r["wall_ms"], r["wall_ms"] * 1e6 / items)
for p in ["results/scale/web-chrome.json", "results/scale/web-safari.json"]:
    d = json.load(open(p))
    b = d["label"]
    for r in d.get("gpu", []):
        if "kernel_ms" in r:
            items = r["n"] * (r["n"] - 1) / 2 if r["workload"] == "nb" else r["n"]
            put(r["workload"], f"WebGPU {b} kernel", r["n"], r["kernel_ms"], r["kernel_ms"] * 1e6 / items)
            put(r["workload"], f"WebGPU {b} with upload+read", r["n"], r["wall_ms"], r["wall_ms"] * 1e6 / items)
    for build, w in d.get("wasm", {}).items():
        for r in w.get("scale", []) if isinstance(w, dict) else []:
            if "ms_per_pass" in r:
                wl, path = r["case"].split("/")
                put(wl, f"wasm {build} {b} {path}", r["n"], r["ms_per_pass"], r["ns_per_item"])

TITLES = {"ab": "Aberration and Doppler (per star)", "vx": "Ship vertices, light-cone meeting (per vertex)",
          "nb": "Newtonian forces, one pass (per unordered pair)", "pn": "Newtonian + 1PN forces, one pass (per body)"}


def fmt_ms(ms):
    return f"{ms:.3g}" if ms < 1000 else f"{ms:,.0f}"


def fmt_ns(ns):
    return f"{ns:.3g}" if ns < 1000 else f"{ns:,.0f}"


for wl in ["ab", "vx", "nb", "pn"]:
    keys = [k for k in rows if k[0] == wl]
    if not keys:
        continue
    print(f"\n#### {TITLES[wl]}: ms per pass (ns per item)\n")
    print("| path | " + " | ".join(f"{n:,}" for n in SIZES) + " |")
    print("|---|" + "---:|" * len(SIZES))
    for k in sorted(keys, key=lambda k: (not k[1].startswith("native"), k[1])):
        cells = [f"{fmt_ms(rows[k][n][0])} ({fmt_ns(rows[k][n][1])})" if n in rows[k] else "" for n in SIZES]
        print(f"| {k[1]} | " + " | ".join(cells) + " |")
