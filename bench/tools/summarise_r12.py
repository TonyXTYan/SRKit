"""Round 12 tables from $R/pools.jsonl (default results/round12): per case, frame times and the slack work's share
of the machine (its jobs/s over the filler alone at user-interactive on every core, `-/ui:all`, same frame size).
Usage: python3 -I tools/summarise_r12.py [dir]"""
import json, sys
R = sys.argv[1] if len(sys.argv) > 1 else 'results/round12'
rows = [json.loads(l) for l in open(f'{R}/pools.jsonl')]
if rows: print(f"{rows[0]['machine']}, core types {rows[0]['core_types']}\n")
for fg_n in sorted({r['fg_n'] for r in rows}):
    rs = [r for r in rows if r['fg_n'] == fg_n]
    ref = [r for r in rs if r['case'] == '-/ui:all']
    full = sum(r['bg_jobs_per_s_first_half'] + r['bg_jobs_per_s_second_half'] for r in ref) / (2 * len(ref)) if ref else float('nan')
    print(f"## Frame of {fg_n} bodies at {rs[0]['hz']:g} Hz; slack share = jobs/s over {full:.2f} (`-/ui:all`)\n")
    print('| case | frame threads | slack threads | frame median / p99 / max ms | over budget | slack share 1st / 2nd half | thermal |')
    print('|---|---:|---:|---|---:|---|---|')
    for r in rs:
        a, b = r['fg_first_half'], r['fg_second_half']
        fr = a['frames'] + b['frames']
        ft = '—' if not fr else f"{a['median_ms']:.2f} / {max(a['p99_ms'], b['p99_ms']):.2f} / {max(a['max_ms'], b['max_ms']):.2f}"
        ob = '—' if not fr else f"{a['over_budget'] + b['over_budget']} / {fr}"
        sh = '—' if not r['bg_threads'] else f"{r['bg_jobs_per_s_first_half'] / full:.0%} / {r['bg_jobs_per_s_second_half'] / full:.0%}"
        th = r['thermal_start'] if r['thermal_start'] == r['thermal_end'] else f"{r['thermal_start']}→{r['thermal_end']}"
        print(f"| `{r['case']}` | {r['fg_threads']} | {r['bg_threads']} | {ft} | {ob} | {sh} | {th or '?'}{' (cooled %ds)' % r['cooled_s'] if r['cooled_s'] >= 1 else ''} |")
    print()
