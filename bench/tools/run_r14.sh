#!/bin/bash
# Round 14's quiet block: the frame on the GPU (Metal, whole frame, fqo0.8, paced at 120 Hz, every frame from the
# same state), beside CPU slack work in another process (`srkit-cputree gaps -/...`, free-running). Does CPU work slow
# the GPU frame (shared power, memory, the submitting thread), and what does the CPU get done meanwhile?
# Laptop idle; powermetrics (cpu_power,gpu_power,thermal) to $PM; each run waits for Nominal first. About 10 minutes.
#   PM=/path/to/powermetrics.txt tools/run_r14.sh
set -u
cd "$(dirname "$0")/.."
R=${R:-results/round14}; mkdir -p $R
T=$R/timeline.txt
stamp() { echo "$(date +%H:%M:%S) $*" | tee -a $T; }
cool() { [ -n "${PM:-}" ] || return 0; for i in $(seq 1 90); do t=$(grep "Current pressure level" "$PM" | tail -1 | awk '{print $4}'); [ "$t" = Nominal ] && return 0; sleep 2; done; stamp "still $t after 180 s"; }
CPU=target/release/srkit-cputree
export LEAF=4 EPS=0.1 PM=${PM:-}
SEC=${SEC:-26}; FROM=${FROM:-5}; TO=${TO:-25}; SLACK=${SLACK:-24}; ALONE=${ALONE:-20}   # GPU loop 26 s, measured 5-25 s;
# slack builds its tree (~2 s), warms 1 s, runs 24 s
SIZES=${SIZES:-"1000000 300000"}; CASES=${CASES:-"ui:all:free in:all:free ut:all:free bg:all:free in:rest:free in:all-1:free"}
$CPU machine | tee -a $T
stamp "block start"
# the slack work alone: the reference (user-interactive, every core) and user-initiated
stamp "slack alone"; OUT=$R/alone COOL=1 $CPU gaps 1 1000000 '-/ui:all:free,-/in:all:free' $ALONE 120 > /dev/null
run() {  # $1 bodies, $2 slack case or none, $3 frame QoS
  cool; stamp "gpu $1 slack $2 frame $3"
  if [ "$2" != none ]; then OUT=$R $CPU gaps 1 1000000 "-/$2" $SLACK 120 > /dev/null & fi
  FRAME_QOS=$3 LOOP_RESET=1 SECONDS_LOOP=$SEC MEASURE_FROM=$FROM MEASURE_TO=$TO LABEL="slack $2" OUT=$R gpu/nbody_gpu flong $1 30 cube > /dev/null
  wait
  sleep 3
}
for N in $SIZES; do
  run $N none ui
  for C in $CASES; do run $N $C ui; done
  run $N in:all:free df
  run $N none ui
done
stamp "block end"
