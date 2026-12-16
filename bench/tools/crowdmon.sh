#!/usr/bin/env bash
# Logs tools/sysmon.sh once a second, with the epoch time, to $1 (JSON lines), until killed. Prints an ALERT line
# on stdout when memory pressure is warning (2, yellow) or critical (4, red), thermal is serious or worse, or a
# sample arrives more than 5 s after the one before (the machine stalled).
out=$1; d=$(cd "$(dirname "$0")" && pwd); prev=$(date +%s)
while true; do
  t=$(python3 -c 'import time;print(f"{time.time():.2f}")')
  s=$(bash "$d/sysmon.sh")
  echo "{\"epoch\": $t, \"sys\": $s}" >> "$out"
  now=${t%.*}
  p=$(echo "$s" | sed -E 's/.*"mem_pressure": ([0-9]+).*/\1/'); th=$(echo "$s" | sed -E 's/.*"thermal": ([0-9]+).*/\1/')
  [ "$p" -ge 2 ] && echo "ALERT memory pressure $p: $s"
  [ "$th" -ge 2 ] && echo "ALERT thermal $th: $s"
  [ $((now - prev)) -gt 5 ] && echo "ALERT stall: $((now - prev)) s between samples"
  prev=$now
  sleep 1
done
