#!/bin/bash
# Round 13's quiet block, CPU only: slack work in small chunks, run free or only in the frame's idle time
# (`srkit-cputree gaps`). Threads named by core type (top, rest, half, all), so the same script runs on any machine.
# Laptop idle; with powermetrics logging to $PM (cpu_power,thermal), each case waits for Nominal first (COOL=1).
# About 8 minutes plus cooling.
#   PM=/path/to/powermetrics.txt tools/run_r13.sh
set -u
cd "$(dirname "$0")/.."
R=${R:-results/round13}; mkdir -p $R
T=$R/timeline.txt
stamp() { echo "$(date +%H:%M:%S) $*" | tee -a $T; }
CPU=target/release/srkit-cputree
export OUT=$R LEAF=4 COOL=1 PM=${PM:-}
$CPU machine | tee -a $T
stamp "block start"
S=10
# 1. A frame of 3e4 bodies at 120 Hz; slack: the walk of a fixed 1e6-body tree, 256 bodies a chunk
REF='ui:all/-,ui:top/-,-/ui:all:free,-/in:all:free,-/ut:all:free'
ALL='ui:all/ui:all:free,ui:all/ui:all:gap,ui:all/in:all:gap,ui:all/ut:all:gap,ui:all/bg:all:gap'
TOP='ui:top/in:rest:free,ui:top/in:rest:gap,ui:top/ui:rest:gap,ui:top/in:all:gap'
FEW='ui:all/in:half:gap,ui:all/in:top:gap'
for G in REF ALL TOP FEW; do stamp "small $G"; $CPU gaps 30000 1000000 "${!G}" $S 120 > /dev/null; done
# 2. The margin and the chunk size, on one case
for M in 0 2; do stamp "margin $M"; MARGIN_MS=$M $CPU gaps 30000 1000000 'ui:all/in:all:gap' $S 120 > /dev/null; done
for C in 64 1024; do stamp "chunk $C"; CHUNK=$C $CPU gaps 30000 1000000 'ui:all/in:all:gap' $S 120 > /dev/null; done
# 3. A frame of 1e5 bodies at 60 Hz
stamp "large"; $CPU gaps 100000 1000000 'ui:all/-,-/ui:all:free,ui:all/ui:all:free,ui:all/ui:all:gap,ui:all/in:all:gap,ui:all/ut:all:gap,ui:top/in:rest:gap' $S 60 > /dev/null
stamp "block end"
