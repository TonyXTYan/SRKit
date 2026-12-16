"""powermetrics text (cpu_power[,gpu_power],thermal) -> CSV: time, per cluster the active frequency (MHz) and busy
cores (sum of per-CPU active residency), CPU power (mW), thermal pressure. Usage: python3 -I tools/pm_csv.py IN > OUT"""
import re, sys
cols = ['time', 'S_mhz', 'S_busy', 'P0_mhz', 'P0_busy', 'P1_mhz', 'P1_busy', 'cpu_mw', 'thermal']
print(','.join(cols))
cluster_of = lambda c: 'P0' if c < 6 else 'P1' if c < 12 else 'S'
row = None
def flush():
    if row and 'thermal' in row:
        print(','.join(str(row.get(k, '')) for k in cols))
for line in open(sys.argv[1], errors='replace'):
    m = re.match(r'\*\*\* Sampled system activity \(\w+ \w+ +\d+ (\d+:\d+:\d+)', line)
    if m:
        flush(); row = {'time': m.group(1), 'S_busy': 0.0, 'P0_busy': 0.0, 'P1_busy': 0.0}; continue
    if row is None: continue
    m = re.match(r'(S|P0|P1)-Cluster HW active frequency: (\d+)', line)
    if m: row[m.group(1) + '_mhz'] = int(m.group(2)); continue
    m = re.match(r'CPU (\d+) active residency: +([\d.]+)%', line)
    if m:
        k = cluster_of(int(m.group(1))) + '_busy'; row[k] = round(row[k] + float(m.group(2)) / 100, 2); continue
    m = re.match(r'CPU Power: (\d+) mW', line)
    if m: row['cpu_mw'] = int(m.group(1)); continue
    m = re.match(r'Current pressure level: (\w+)', line)
    if m: row['thermal'] = m.group(1)
flush()
