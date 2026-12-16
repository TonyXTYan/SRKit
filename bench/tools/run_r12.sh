#!/bin/bash
# Round 12's quiet block, CPU only: pool sizes and QoS pairs for a frame beside slack work (`srkit-cputree pools`).
# Thread counts are named by core type (top = the fastest type's count, rest = the others, half, all), so the same
# script runs on any machine. Laptop idle. With powermetrics logging to $PM (cpu_power,thermal), each case waits for
# Nominal thermal pressure first (COOL=1). About 10 minutes plus cooling.
#   PM=/path/to/powermetrics.txt tools/run_r12.sh
set -u
cd "$(dirname "$0")/.."
R=${R:-results/round12}; mkdir -p $R
T=$R/timeline.txt
stamp() { echo "$(date +%H:%M:%S) $*" | tee -a $T; }
CPU=target/release/srkit-cputree
export OUT=$R LEAF=4 COOL=1 PM=${PM:-}
$CPU machine | tee -a $T
stamp "block start"
S=10
# 1. A frame that fits 120 Hz on the top cores (3e4 bodies), beside every pairing
A='ui:top/-,ui:all/-,-/ui:all,-/in:all,-/ui:rest,-/in:rest,-/ut:all'            # references: each pool alone
B='ui:top/ui:rest,ui:top/in:rest,ui:top/df:rest,ui:top/ut:rest,ui:top/bg:rest'   # split: frame on top, slack on rest
C='ui:top/ui:all,ui:top/in:all,ui:top/df:all,ui:top/ut:all,ui:top/bg:all'        # oversubscribed: slack on every core
D='in:top/in:rest,in:top/ut:rest,df:top/ut:rest'                                 # a lower class for the frame
E='ui:all/in:rest,ui:all/ut:rest,ui:half/in:half,ui:top/in:top'                  # other splits
F='ui:top/ut:restp,ui:top/bg:restp,ui:top/in:restp'                              # slack promoted halfway
for G in A B C D E F; do stamp "small $G"; $CPU pools 30000 1000000 "${!G}" $S 120 > /dev/null; done
# 2. A frame that needs more than the top cores (1e5 bodies, 60 Hz): split or share?
stamp "large"; $CPU pools 100000 1000000 'ui:top/-,ui:all/-,ui:top/in:rest,ui:top/ut:rest,ui:all/in:rest,ui:all/ut:rest,ui:half/in:half,-/ui:all' $S 60 > /dev/null
stamp "block end"
