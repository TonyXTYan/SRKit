#!/bin/bash
# Round 11's quiet block, CPU only (no browser pages): the f64 CPU tree at leaf 4 against 16, then a paced foreground
# frame beside a background filler in each QoS class (`srkit-cputree mix`). Laptop idle; powermetrics with
# cpu_power,thermal if you can. About 14 minutes. Timeline in results/round11/timeline.txt.
set -u
cd "$(dirname "$0")/.."
R=results/round11; mkdir -p $R
T=$R/timeline.txt
stamp() { echo "$(date +%H:%M:%S) $*" | tee -a $T; }
CPU=target/release/srkit-cputree
export OUT=$R LEAF=4
stamp "block start"
# 1. The CPU tree's leaf size (round 10 timed only 16)
for L in 4 16; do
  for D in cube plummer; do LEAF=$L $CPU bh0.7,bq0.8 300000,1000000 $D 6,18 ui > /dev/null; done; stamp "cpu leaf $L done"; done
sleep 30
# 2. The filler alone, per class: what it gets done with the machine to itself (20 s each)
stamp "filler alone"; $CPU mix 100000 1000000 0 ui18,ut18,bg18 20 120 > /dev/null
sleep 30
# 3. A 120 Hz frame of 1e5 bodies on 6 threads (the Super cores' count), then on 18, beside each filler.
#    `none` first and last shows any drift (heat) across the group; `ui18` is the filler with no QoS difference;
#    a trailing p promotes the filler to user-interactive halfway (its deadline near).
for FT in 6 18; do
  stamp "frame fg$FT"; $CPU mix 100000 1000000 $FT none,ui18,in18,ut18,bg18,ut6,bg6,ut18p,bg18p,none 20 120 > /dev/null
  sleep 30
done
# 4. Frames back to back (no pacing) on 18 threads: the most the foreground can take
stamp "frame b2b"; $CPU mix 100000 1000000 18 none,ut18,bg18,none 20 0 > /dev/null
stamp "block end"
