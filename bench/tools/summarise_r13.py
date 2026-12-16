"""Round 13 tables from $R/gaps.jsonl (default results/round13): per case, frame times, slack chunks still running
when a frame starts, and the slack work's share: its bodies/s over the same slack work alone, free, at
user-interactive on every core (`-/ui:all:free`, first one seen). Usage: python3 -I tools/summarise_r13.py [dir]"""
import json, sys
R = sys.argv[1] if len(sys.argv) > 1 else 'results/round13'
rows = [json.loads(l) for l in open(f'{R}/gaps.jsonl')]
if rows: print(f"{rows[0]['machine']}, core types {rows[0]['core_types']}\n")
ref = [r for r in rows if r['case'] == '-/ui:all:free']
full = (ref[0]['bg_bodies_per_s_first_half'] + ref[0]['bg_bodies_per_s_second_half']) / 2 if ref else float('nan')
print(f"Slack share = slack bodies/s over {full / 1e6:.2f} M/s (`-/ui:all:free`)\n")
print('| frame | case | chunk | margin | frame median / p99 / max ms | over budget | chunks running at frame start | slack share 1st / 2nd | thermal |')
print('|---|---|---:|---:|---|---:|---:|---|---|')
for r in rows:
    a, b = r['fg_first_half'], r['fg_second_half']
    fr = a['frames'] + b['frames']
    ft = '—' if not fr else f"{a['median_ms']:.2f} / {max(a['p99_ms'], b['p99_ms']):.2f} / {max(a['max_ms'], b['max_ms']):.2f}"
    ob = '—' if not fr else f"{a['over_budget'] + b['over_budget']} / {fr}"
    sh = '—' if not r['bg_threads'] else f"{r['bg_bodies_per_s_first_half'] / full:.0%} / {r['bg_bodies_per_s_second_half'] / full:.0%}"
    busy = r['slack_chunks_running_at_frame_start']
    th = r['thermal_start'] if r['thermal_start'] == r['thermal_end'] else f"{r['thermal_start']}→{r['thermal_end']}"
    print(f"| {r['fg_n']} @ {r['hz']:g} Hz | `{r['case']}` | {r['chunk']} | {r['margin_ms']:g} | {ft} | {ob} | {'—' if busy is None else f'{busy:.2f}'} | {sh} | {th or '?'}{' (cooled %ds)' % r['cooled_s'] if r['cooled_s'] >= 1 else ''} |")
