"""Round 14: the GPU frame (Metal, results/round14/metal.jsonl) beside CPU slack work (gaps.jsonl), in run order.
Slack share is slack bodies/s over the slack work alone at user-interactive on every core (`-/ui:all:free`).
Usage: python3 -I tools/summarise_r14.py [dir]"""
import json, sys
R = sys.argv[1] if len(sys.argv) > 1 else 'results/round14'
gpu = [json.loads(l) for l in open(f'{R}/metal.jsonl') if '"measured"' in l]
alone = [json.loads(l) for l in open(f'{R}/alone/gaps.jsonl')]
beside = [json.loads(l) for l in open(f'{R}/gaps.jsonl')]
ref = next(r for r in alone if r['case'] == '-/ui:all:free')
full = (ref['bg_bodies_per_s_first_half'] + ref['bg_bodies_per_s_second_half']) / 2
print(f"Slack alone: " + ', '.join(f"`{r['case']}` {(r['bg_bodies_per_s_first_half'] + r['bg_bodies_per_s_second_half']) / 2 / full:.0%}" for r in alone) + f" (100 % = {full / 1e6:.2f} M bodies/s)\n")
print('| bodies | slack work | frame QoS | GPU ms median / p99 | wall ms median / p99 / max | late (wall > 8.3 ms) | slack share |')
print('|---:|---|---|---|---|---:|---:|')
it = iter(beside)
for g in gpu:
    m = g['measured']; lab = g['label'].replace('slack ', '')
    sh = '—'
    if lab != 'none':
        r = next(it); assert r['case'] == '-/' + lab, (r['case'], lab)
        sh = f"{(r['bg_bodies_per_s_first_half'] + r['bg_bodies_per_s_second_half']) / 2 / full:.0%}"
    print(f"| {g['n']} | `{lab}` | {g['frame_qos']} | {m['gpu_ms_median']} / {m['gpu_ms_p99']} | {m['wall_ms_median']} / {m['wall_ms_p99']} / {m['wall_ms_max']} | {m['wall_over_budget']} / {m['frames']} | {sh} |")
