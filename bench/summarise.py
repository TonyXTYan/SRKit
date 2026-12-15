"""Combine results/*.json into results/summary.json and results/summary.md (the median of the runs per case)."""
import glob
import json
import os
import statistics

here = os.path.dirname(os.path.abspath(__file__))
res = os.path.join(here, 'results')


def load(pattern):
    runs = [json.load(open(p)) for p in sorted(glob.glob(os.path.join(res, pattern)))]
    if not runs:
        return {}, {}
    keys = runs[0]['ns_per_op'].keys()
    return {k: statistics.median(r['ns_per_op'][k] for r in runs) for k in keys}, runs[0]


native, nmeta = load('native-*.json')
node, jmeta = load('node-*.json')
py, pmeta = load('python.json')


def f(v):
    if v is None:
        return ''
    return f'{v:,.0f}' if v >= 100 else f'{v:.1f}' if v >= 10 else f'{v:.2f}'


ops = ['add', 'sub', 'cmp', 'arrived']
rows = []
for env, src, prefix, kinds in [
    ('Rust, native', native, '', [('f64 (wrong at this epoch)', 'f64'), ('SRKit 384-bit', 'u384'), ('SRKit 512-bit', 'u512'),
                                  ('SRKit 768-bit', 'u768'), ('SRKit 1,024-bit', 'u1024'), ('num-bigint', 'bigint')]),
    ('WebAssembly (Node)', node, 'wasm ', [('f64 (wrong at this epoch)', 'f64'), ('SRKit 384-bit', 'u384'), ('SRKit 512-bit', 'u512'),
                                          ('SRKit 768-bit', 'u768'), ('SRKit 1,024-bit', 'u1024'), ('num-bigint', 'bigint')]),
    ('JavaScript (Node)', node, 'js ', [('Number (wrong at this epoch)', 'f64'), ('BigInt', 'bigint')]),
    ('Python', py, '', [('int', 'int'), ('gmpy2 (GMP)', 'gmpy2'), ('Fraction', 'fraction'), ('mpmath, 120 digits', 'mpmath')]),
]:
    for label, k in kinds:
        rows.append((env, label, [src.get(f'{prefix}{op}/{k}') for op in ops]))

draw = [
    ('Aberration and Doppler of one direction', 'draw/aberrate', 'api optics.aberrate'),
    ('One vertex of an inertial ship (light-cone meeting)', 'draw/seen_inertial', 'api body.seenBatch inertial (per vertex)'),
    ('One vertex of a Born-rigid accelerating ship', 'draw/seen_born', 'api body.seenBatch born (per vertex)'),
    ('A 17-segment worldline seen from an event (SRKit)', 'draw/worldline_seen', None),
    ('The same, naive: fixed steps back, then bisection', 'draw/worldline_naive', None),
]

summary = {
    'machine': nmeta.get('cpu'), 'node': jmeta.get('node'), 'srkit_module_sha256': jmeta.get('srkit_module_sha256'),
    'python': pmeta.get('python'), 'gmpy2': pmeta.get('gmpy2'), 'mpmath': pmeta.get('mpmath'),
    'native': native, 'node_results': node, 'python_results': py,
}
# Ratios are taken within each run (the two numbers measured minutes apart on the same machine), then the median
# and range over the runs: this machine's speed drifts between runs by up to 2x, a ratio much less.
nruns = [json.load(open(p))['ns_per_op'] for p in sorted(glob.glob(os.path.join(res, 'native-*.json')))]
jruns = [json.load(open(p))['ns_per_op'] for p in sorted(glob.glob(os.path.join(res, 'node-*.json')))]
pairs = {
    'exact arrival check: num-bigint / SRKit 384-bit (native)': (nruns, 'arrived/bigint', 'arrived/u384'),
    'exact arrival check: JS BigInt / SRKit 384-bit (WebAssembly)': (jruns, 'js arrived/bigint', 'wasm arrived/u384'),
    'exact arrival check: num-bigint / SRKit 384-bit (WebAssembly)': (jruns, 'wasm arrived/bigint', 'wasm arrived/u384'),
    'SRKit 384-bit / f64 arrival check (native; f64 wrong here)': (nruns, 'arrived/u384', 'arrived/f64'),
    'worldline sighting: naive / SRKit (native)': (nruns, 'draw/worldline_naive', 'draw/worldline_seen'),
    'worldline sighting: naive / SRKit (WebAssembly)': (jruns, 'wasm draw/worldline_naive', 'wasm draw/worldline_seen'),
}
summary['headline'] = {}
for name, (runs, a, b) in pairs.items():
    v = [r[a] / r[b] for r in runs]
    summary['headline'][name] = {'median': statistics.median(v), 'min': min(v), 'max': max(v)}
summary['headline']['exact arrival check: Python int / SRKit 384-bit native (one run)'] = {
    'median': py['arrived/int'] / native['arrived/u384'], 'min': None, 'max': None}
json.dump(summary, open(os.path.join(res, 'summary.json'), 'w'), indent=2)

out = ['| Where | Number type | add | sub | cmp | arrived |', '|---|---|--:|--:|--:|--:|']
for env, label, vals in rows:
    out.append(f'| {env} | {label} | ' + ' | '.join(f(v) for v in vals) + ' |')
out += ['', '| Per-frame step | native ns | WebAssembly ns | JS API ns | per 16.7 ms frame, native | per frame, WebAssembly |',
        '|---|--:|--:|--:|--:|--:|']
for label, k, api in draw:
    a, b, c = native[k], node['wasm ' + k], node.get(api) if api else None
    out.append(f'| {label} | {f(a)} | {f(b)} | {f(c)} | {16.7e6 / a:,.0f} | {16.7e6 / b:,.0f} |')
out += ['', f"Through SRKit's JavaScript API (times passed as decimal text): time.arrived {f(node['api time.arrived (decimal text in)'])} ns per call."]
out += ['', 'Ratios (median over runs, range in brackets):'] + [
    f"- {k}: {v['median']:.1f}x" + (f" ({v['min']:.1f} to {v['max']:.1f})" if v['min'] is not None else '')
    for k, v in summary['headline'].items()]
out += ['', f"Machine: {summary['machine']}; Node {summary['node']}; Python {summary['python']}, gmpy2 {summary['gmpy2']}, "
        f"mpmath {summary['mpmath']}. Median of three runs (Python one), each the median of nine batches."]
open(os.path.join(res, 'summary.md'), 'w').write('\n'.join(out) + '\n')
print('\n'.join(out))
