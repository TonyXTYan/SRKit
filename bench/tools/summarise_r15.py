"""Round 15 tables from results/round15/web-r15-*.json. Usage: python3 -I tools/summarise_r15.py [dir]"""
import json, sys, glob, os
R = sys.argv[1] if len(sys.argv) > 1 else 'results/round15'
f = lambda v, d=2: '—' if v is None else (f'{v:.{d}f}' if isinstance(v, float) else str(v))
print('## Exactness checks (GPU estimate + exact settle against the exact list)\n')
print('| page | radius ly | beta | estimate | margin (frames) | frames | arrivals | missed | extra | flagged per arrival | recompute ms |')
print('|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|')
pages = [json.load(open(p)) for p in sorted(glob.glob(f'{R}/web-r15-*.json'), key=os.path.getmtime)]
for r in pages:
    c = r.get('check')
    if c: print(f"| {r['label']} | {r['radius']} | {r['beta']} | {r.get('est', 'raw')} | {r['margin']} | {c['frames']} | {c['arrivals']} | {c['missed']} | {c['extra']} | {c['flagged_per_arrival']:.2f} | {f(r.get('recompute_ms_one_thread'), 1)} |")
print('\n## Frames (budget 8.33 ms; wall = frame start to decisions done)\n')
print('| page | N-body | config | workers | frames | wall median / p99 / max | late | GPU ms | readback ms | CPU ms median / p99 | worker ms | flagged / arrived a frame | rAF gap |')
print('|---|---:|---|---|---:|---|---:|---:|---:|---|---:|---|---:|')
for r in pages:
    for x in r.get('rows', []):
        w = x['workers'] if not isinstance(x['workers'], dict) else ' '.join(f'{k}:{v}' for k, v in sorted(x['workers'].items(), key=lambda kv: int(kv[0])))
        print(f"| {r['label']} | {r['nbody']} | `{x['config']}` | {w} | {x['frames']} | {f(x['wall_ms_median'])} / {f(x['wall_ms_p99'])} / {f(x['wall_ms_max'])} | {x['late']} | {f(x['gpu_ms_median'])} | {f(x['readback_ms_median'])} | {f(x['cpu_ms_median'])} / {f(x['cpu_ms_p99'])} | {f(x['worker_ms_median'])} | {f(x['flagged_mean'], 0)} / {f(x['inside_mean'], 0)} | {f(x['raf_gap_ms_median'], 1)} |")
    for k in ('device_lost', 'gpu_errors', 'error'):
        if r.get(k): print(f"\n{r['label']}: {k}: {r[k]}")
    if r.get('hidden'): print(f"\n{r['label']}: the page was hidden at some point (timings throttled)")
