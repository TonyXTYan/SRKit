#!/bin/bash
# Round 10's foreground block: the CPU over its core types, leaf size, frames and frame loops (Metal, Chrome,
# Safari). Laptop idle, pages visible, powermetrics with cpu_power,gpu_power,thermal. Timeline in results/round10.
set -u
cd "$(dirname "$0")/.."
R=results/round10; mkdir -p $R
T=$R/timeline.txt
stamp() { echo "$(date +%H:%M:%S) $*" | tee -a $T; }
waitfor() { for i in $(seq 1 240); do if [ -f results/scale/web-$1.json ] && grep -q '"finished": *true' results/scale/web-$1.json; then mv results/scale/web-$1.json $R/; return 0; fi; sleep 5; done; stamp "TIMEOUT $1"; }
web() { stamp "start $2 $1"; open -a "$1" "http://localhost:8765/$3"; sleep 3; waitfor $2; stamp "end $2"; }
CPU=target/release/srkit-cputree
stamp "block start"
# 1. CPU: thread count x QoS at 3e5, then the best settings at 1e6, and the near field alone
for t in 1 2 4 6 8 12 18; do for qn in ui ut bg; do stamp "cpu t=$t qos=$qn"; OUT=$R $CPU bh0.7 300000 cube $t $qn > /dev/null; done; done
stamp "cpu 1e6"; OUT=$R $CPU bh0.7,bq0.8 1000000 cube 6,12,18 ui > /dev/null
OUT=$R $CPU bh0.7,bq0.8,bn0.8 100000,1000000 plummer 18 ui > /dev/null
OUT=$R $CPU bn0.8 100000,1000000 cube 18 ui > /dev/null
stamp "cpu done"
# 2. Metal: leaf size with the far-first walk; frames; the far field alone
for L in 1 2 4 8 16; do for D in cube plummer; do LEAF=$L OUT=$R/metal-leaf gpu/nbody_gpu gqo0.8,gqo0.6 100000,1000000 30 $D > /dev/null; done; done
stamp "metal leaf done"
for D in cube plummer; do LEAF=4 OUT=$R/metal-frame gpu/nbody_gpu fqo0.8,gfq0.8 10000,100000,300000,1000000 30 $D > /dev/null; done
stamp "metal frames done"
# 3. Metal frame loops, 60 s each: paced at 120 Hz, at 1e5 and 1e6 (softened, no reset)
stamp "start metal loop 1e5"; LEAF=4 EPS=0.1 SECONDS_LOOP=60 OUT=$R/metal-loop gpu/nbody_gpu flong 100000 30 cube > /dev/null; stamp "end metal loop 1e5"
stamp "start metal loop 1e6"; LEAF=4 EPS=0.1 SECONDS_LOOP=60 OUT=$R/metal-loop gpu/nbody_gpu flong 1000000 30 cube > /dev/null; stamp "end metal loop 1e6"
# 4. Chrome
for L in 1 4 16; do
  web "Google Chrome" r10-chrome-leaf$L "nbody.html?label=r10-chrome-leaf$L&methods=gqo0.8,gqo0.6&sizes=10000,100000,1000000&leaf=$L"
  web "Google Chrome" r10-chrome-plummer-leaf$L "nbody.html?label=r10-chrome-plummer-leaf$L&methods=gqo0.8,gqo0.6&sizes=10000,100000,1000000&leaf=$L&dist=plummer"
done
web "Google Chrome" r10-chrome-frame "frame.html?label=r10-chrome-frame&sizes=10000,100000,300000,1000000&methods=fqo0.8&leaf=4"
web "Google Chrome" r10-chrome-loop "frame.html?label=r10-chrome-loop&sizes=100000,1000000&methods=fqo0.8&leaf=4&loop=60"
# 5. Safari
for L in 1 4 16; do
  web Safari r10-safari-leaf$L "nbody.html?label=r10-safari-leaf$L&methods=gqo0.8,gqo0.6&sizes=10000,100000,1000000&leaf=$L"
done
web Safari r10-safari-frame "frame.html?label=r10-safari-frame&sizes=10000,100000,300000,1000000&methods=fqo0.8&leaf=4"
web Safari r10-safari-loop "frame.html?label=r10-safari-loop&sizes=100000,1000000&methods=fqo0.8&leaf=4&loop=60"
stamp "block end"
