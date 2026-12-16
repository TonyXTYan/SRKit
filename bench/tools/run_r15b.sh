#!/bin/bash
# Round 15b: round 15 again on a display at up to 120 Hz, with the GPU timer fixed and 1, 2 or 3 frames in flight
# (web/arrive.html?inflight=). Laptop idle, browser windows visible, powermetrics to $PM if you can. About 12 minutes.
#   PM=/path/to/powermetrics.txt tools/run_r15b.sh
set -u
cd "$(dirname "$0")/.."
R=results/round15b; mkdir -p $R
T=$R/timeline.txt
stamp() { echo "$(date +%H:%M:%S) $*" | tee -a $T; }
cool() { [ -n "${PM:-}" ] || return 0; for i in $(seq 1 90); do t=$(grep "Current pressure level" "$PM" | tail -1 | awk '{print $4}'); [ "$t" = Nominal ] && return 0; sleep 2; done; stamp "still $t after 180 s"; }
waitfor() { for i in $(seq 1 360); do if [ -f results/scale/web-$1.json ] && grep -q '"finished": *true' results/scale/web-$1.json; then mv results/scale/web-$1.json $R/; return 0; fi; sleep 5; done; stamp "TIMEOUT $1"; }
web() { cool; stamp "start $2 $1"; open -a "$1" "http://localhost:8765/$3"; sleep 3; waitfor $2; stamp "end $2"; }
curl -s -o /dev/null http://localhost:8765/arrive.html || { python3 -I web/server.py > $R/server.log 2>&1 & sleep 1; }
stamp "block start"
BASE="events=1000000&perframe=400&radius=100&workers=16&seconds=10&hz=120"
for B in "Google Chrome:chrome" "Safari:safari"; do
  APP=${B%%:*}; L=${B##*:}
  for I in 1 2 3; do
    web "$APP" r15b-$L-main-if$I "arrive.html?label=r15b-$L-main-if$I&$BASE&nbody=300000&check=10&inflight=$I&configs=gpu:1,gpu:4,cpu:16,auto,auto:w2000"
  done
  for I in 1 2; do
    web "$APP" r15b-$L-heavy-if$I "arrive.html?label=r15b-$L-heavy-if$I&$BASE&nbody=1000000&check=0&inflight=$I&configs=gpu:2,cpu:16,auto"
  done
  web "$APP" r15b-$L-nonbody "arrive.html?label=r15b-$L-nonbody&$BASE&nbody=0&check=0&inflight=1&configs=gpu:1,gpu:4,cpu:4,cpu:16"
done
stamp "block end"
