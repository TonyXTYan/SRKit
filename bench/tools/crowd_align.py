"""Averages the system logs over each crowd-ladder step's measuring window.

    python3 tools/crowd_align.py <steps.json> <sysmon.jsonl> <mactop.jsonl>

steps.json: {"10 measuring": [t0, t1], ...} (epoch seconds, from the page). Prints a Markdown table.
"""
import json, sys, datetime as dt
steps = json.load(open(sys.argv[1]))
sysm = [json.loads(l) for l in open(sys.argv[2]) if l.strip()]
mac = []
for l in open(sys.argv[3]):
    if l.strip():
        d = json.loads(l)
        d["epoch"] = dt.datetime.fromisoformat(d["timestamp"]).timestamp()
        mac.append(d)
def mean(v):
    v = [x for x in v if x is not None]
    return sum(v) / len(v) if v else None
def f(x, p=0):
    return "–" if x is None else f"{x:.{p}f}"
print("| bodies | window (local) | samples | RAM used GB | RAM avail GB | pressure | swap | CPU % (all, mactop) | P-cores % | S-cores % | GPU busy % | GPU MHz | GPU W | CPU W | SoC/GPU °C | DRAM GB/s |")
print("|---|---|---:|---:|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|---:|")
for k, (t0, t1) in steps.items():
    if not k.endswith(("measuring", "held")):
        continue
    t1 = t1 + 0.25
    s = [x["sys"] for x in sysm if t0 <= x["epoch"] <= t1]
    m = [x for x in mac if t0 - 0.5 <= x["epoch"] <= t1 + 0.5]
    sm = lambda key: mean([x["soc_metrics"][key] for x in m])
    used = mean([x["memory"]["used"] / 1e9 for x in m])
    avail = mean([x["mem_available_gb"] for x in s]) or mean([x["memory"]["available"] / 1e9 for x in m])
    press = sorted({x["mem_pressure"] for x in s} | {x["memory"]["pressure_level"] for x in m})
    swap = max([x["memory"]["swap_used"] for x in m] or [0]) / 1e6
    when = dt.datetime.fromtimestamp(t0).strftime("%H:%M:%S") + "–" + dt.datetime.fromtimestamp(t1).strftime("%H:%M:%S")
    temps = f(sm("soc_temp")) + " / " + f(sm("gpu_temp")) if m else "–"
    print(f"| {k} | {when} | {len(s)}+{len(m)} | {f(used, 1)} | {f(avail, 1)} | {press} | {swap:.0f} MB | {f(mean([x['cpu_usage'] for x in m]))} | {f(sm('p_cluster_active') if m else None)} | {f(sm('s_cluster_active') if m else None)} | {f(sm('gpu_active') if m else mean([x['gpu_util_pct'] for x in s]))} | {f(sm('gpu_freq_mhz') if m else None)} | {f(sm('gpu_power') if m else None, 1)} | {f(sm('cpu_power') if m else None, 1)} | {temps} | {f(sm('dram_bw_combined_gbs') if m else None)} |")
