"""Round 11 tables from results/round11 (cpu.jsonl, mix.jsonl). Usage: python3 -I tools/summarise_r11.py"""
import json, collections
R = 'results/round11'
print('## CPU tree, leaf 4 against 16 (build + walk ms, median error)')
rows = [json.loads(l) for l in open(f'{R}/cpu.jsonl')]
key = lambda r: (r['dist'], r['n'], r['method'], r['threads'])
by = collections.defaultdict(dict)
for r in rows: by[key(r)][r['leaf']] = r
print('| dist | n | method | threads | leaf 16: build / walk / err | leaf 4: build / walk / err | walk 16/4 |')
print('|---|---:|---|---:|---|---|---:|')
for k in sorted(by):
    a, b = by[k].get(16), by[k].get(4)
    if not (a and b): continue
    f = lambda r: f"{r['build_ms']:.1f} / {r['walk_ms']:.1f} / {r['rel_median']:.2e}"
    print(f"| {k[0]} | {k[1]} | {k[2]} | {k[3]} | {f(a)} | {f(b)} | {a['walk_ms'] / b['walk_ms']:.2f} |")
print()
print('## Frame beside filler')
print('| fg threads | hz | filler | frame median / p99 / max ms (1st half) | over budget | (2nd half) | over | filler jobs/s 1st / 2nd |')
print('|---:|---:|---|---|---:|---|---:|---|')
for l in open(f'{R}/mix.jsonl'):
    r = json.loads(l); a, b = r['fg_first_half'], r['fg_second_half']
    f = lambda h: '—' if not h['frames'] else f"{h['median_ms']:.2f} / {h['p99_ms']:.2f} / {h['max_ms']:.2f}"
    print(f"| {r['fg_threads']} | {r['hz']:g} | {r['spec']} | {f(a)} | {a['over_budget']}/{a['frames']} | {f(b)} | {b['over_budget']}/{b['frames']} | {r['bg_jobs_per_s_first_half']:.2f} / {r['bg_jobs_per_s_second_half']:.2f} |")
