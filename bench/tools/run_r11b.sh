#!/bin/bash
# Round 11, follow-up (about 4 minutes, CPU only): (1) round 10's utility measurement again, as round 10 ran it (the
# program's main thread, at its default QoS, waits on the pool); (2) the filler alone with its calling thread at its
# own class or at user-interactive, to test a QoS override; (3) a 120 Hz frame small enough to meet its budget on
# 6 threads (3e4 bodies) beside each filler.
set -u
cd "$(dirname "$0")/.."
R=results/round11/followup; mkdir -p $R
T=results/round11/timeline.txt
stamp() { echo "$(date +%H:%M:%S) $*" | tee -a $T; }
CPU=target/release/srkit-cputree
export OUT=$R LEAF=4
stamp "followup start"
LEAF=16 $CPU bh0.7 300000 cube 18 ui,ut,bg > /dev/null; stamp "followup r10 repeat done"
sleep 15
$CPU mix 100000 1000000 0 ut18,bg18 10 120 > /dev/null
FILLER_CALLER=ui $CPU mix 100000 1000000 0 ut18,bg18 10 120 > /dev/null; stamp "followup caller done"
sleep 15
$CPU mix 30000 1000000 6 none,ui18,ut18,bg18,none 10 120 > /dev/null
FILLER_CALLER=ui $CPU mix 30000 1000000 6 ut18,bg18 10 120 > /dev/null
stamp "followup end"
