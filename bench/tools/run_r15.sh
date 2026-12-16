#!/bin/bash
# Round 15's foreground block: light arrivals estimated on the GPU and settled exactly on the CPU, in Chrome and
# Safari (web/arrive.html). Laptop idle, browser windows visible (hidden pages throttle), powermetrics
# (cpu_power,gpu_power,thermal) to $PM if you can. About 12 minutes. Timeline in results/round15/timeline.txt.
#   PM=/path/to/powermetrics.txt tools/run_r15.sh
set -u
cd "$(dirname "$0")/.."
R=results/round15; mkdir -p $R
T=$R/timeline.txt
stamp() { echo "$(date +%H:%M:%S) $*" | tee -a $T; }
cool() { [ -n "${PM:-}" ] || return 0; for i in $(seq 1 90); do t=$(grep "Current pressure level" "$PM" | tail -1 | awk '{print $4}'); [ "$t" = Nominal ] && return 0; sleep 2; done; stamp "still $t after 180 s"; }
waitfor() { for i in $(seq 1 360); do if [ -f results/scale/web-$1.json ] && grep -q '"finished": *true' results/scale/web-$1.json; then mv results/scale/web-$1.json $R/; return 0; fi; sleep 5; done; stamp "TIMEOUT $1"; }
web() { cool; stamp "start $2 $1"; open -a "$1" "http://localhost:8765/$3"; sleep 3; waitfor $2; stamp "end $2"; }
curl -s -o /dev/null http://localhost:8765/arrive.html || { python3 -I web/server.py > $R/server.log 2>&1 & sleep 1; }
stamp "block start"
BASE="events=1000000&perframe=400&radius=100&workers=16&seconds=10"
MAIN="configs=gpu:1,gpu:2,gpu:4,gpu:8,gpu:16,cpu:4,cpu:8,cpu:16,auto,gpu:4:w2000,cpu:16:w2000,auto:w2000"
HEAVY="configs=gpu:2,gpu:8,cpu:16,auto"
for B in "Google Chrome:chrome" "Safari:safari"; do
  APP=${B%%:*}; L=${B##*:}
  web "$APP" r15-$L-main "arrive.html?label=r15-$L-main&$BASE&nbody=300000&check=30&$MAIN"
  web "$APP" r15-$L-heavy "arrive.html?label=r15-$L-heavy&$BASE&nbody=1000000&check=0&$HEAVY"
  web "$APP" r15-$L-nonbody "arrive.html?label=r15-$L-nonbody&$BASE&nbody=0&check=0&configs=gpu:1,gpu:4,cpu:4,cpu:16,auto"
done
# precision of the GPU's estimate (exactness checks, short): far events in f32, the same rebased, a moving seat
web "Google Chrome" r15-chrome-far-raw "arrive.html?label=r15-chrome-far-raw&events=1000000&perframe=400&radius=10000&est=raw&margin=1&nbody=0&workers=8&check=60&configs=gpu:4&seconds=3"
web "Google Chrome" r15-chrome-far-raw8 "arrive.html?label=r15-chrome-far-raw8&events=1000000&perframe=400&radius=10000&est=raw&margin=8&nbody=0&workers=8&check=60&configs=gpu:4&seconds=3"
web "Google Chrome" r15-chrome-far-rebased "arrive.html?label=r15-chrome-far-rebased&events=1000000&perframe=400&radius=10000&est=rebased&margin=0.1&nbody=0&workers=8&check=60&configs=gpu:4&seconds=3"
web "Google Chrome" r15-chrome-beta "arrive.html?label=r15-chrome-beta&events=1000000&perframe=400&radius=100&beta=0.9&est=raw&margin=1&nbody=0&workers=8&check=60&configs=gpu:4&seconds=3"
stamp "block end"
