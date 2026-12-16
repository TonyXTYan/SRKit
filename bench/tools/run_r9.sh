#!/bin/bash
# Round 9's foreground block: everything timed, in one go, with the laptop idle and powermetrics logging.
# Each step is stamped in results/round9/timeline.txt so the powermetrics log can be lined up with it.
set -u
cd "$(dirname "$0")/.."
R=results/round9; mkdir -p $R
T=$R/timeline.txt
stamp() { echo "$(date +%H:%M:%S) $*" | tee -a $T; }
waitfor() { for i in $(seq 1 240); do if [ -f results/scale/web-$1.json ] && grep -q '"finished": *true' results/scale/web-$1.json; then mv results/scale/web-$1.json $R/; return 0; fi; sleep 5; done; stamp "TIMEOUT $1"; }
web() { stamp "start $2 $1"; open -a "$1" "http://localhost:8765/$3"; sleep 3; waitfor $2; stamp "end $2"; }
# Round 9 ran at leaf 16, the default then (round 10 made 4 the default); pinned here so a rerun matches. The walks
# have changed since (far-first in round 10), so a rerun times today's code at round 9's settings.
export LEAF=16
stamp "block start"
# 1. Metal soak at 1e6: the slow state, one run every few seconds for about a minute
stamp "start metal soak"
for i in $(seq 1 15); do OUT=$R/metal-soak gpu/nbody_gpu gbo0.7,bh0.7 1000000 30 cube > /dev/null; done
stamp "end metal soak"
# 2. Metal: every method, cube and Plummer
for D in cube plummer; do
  stamp "start metal $D"
  OUT=$R/metal-$D gpu/nbody_gpu bh0.7,gbo,gbo0.7,gqo0.6,gqo0.8,gpo0.7,gpq0.8,fbo0.7,fqo0.8 10000,100000,300000,1000000 30 $D > /dev/null
  GROUP=32 OUT=$R/metal-$D gpu/nbody_gpu ggo0.6,ggo0.8 10000,100000,300000,1000000 30 $D > /dev/null
  stamp "end metal $D"
done
OUT=$R/metal-check gpu/nbody_gpu fcheck 1000,10000 30 cube > /dev/null; stamp "metal fcheck done"
# 3. Chrome: soak, then the methods (subgroup sort on, then off), then the frame page
web "Google Chrome" r9-chrome-soak "nbody.html?label=r9-chrome-soak&methods=gbo0.7,bh0.7,gbo0.7,bh0.7,gbo0.7,bh0.7,gbo0.7,bh0.7,gbo0.7,bh0.7&sizes=1000000&leaf=16"
web "Google Chrome" r9-chrome-cube "nbody.html?label=r9-chrome-cube&methods=bh0.7,gbo0.7,gqo0.8,bh,gbo,gqo0.6&sizes=10000,100000,300000,1000000&qpasses=32&leaf=16"
web "Google Chrome" r9-chrome-plummer "nbody.html?label=r9-chrome-plummer&methods=bh0.7,gbo0.7,gqo0.8,bh,gbo,gqo0.6&sizes=10000,100000,300000,1000000&qpasses=32&dist=plummer&leaf=16"
web "Google Chrome" r9-chrome-nosg "nbody.html?label=r9-chrome-nosg&methods=gbo0.7&sizes=10000,100000,1000000&sg=0&leaf=16"
web "Google Chrome" r9-chrome-frame "frame.html?label=r9-chrome-frame&sizes=10000,100000,300000,1000000&methods=fbo0.7,fqo0.8&qpasses=32&leaf=16"
# 4. Safari: the same
web Safari r9-safari-cube "nbody.html?label=r9-safari-cube&methods=bh0.7,gbo0.7,gqo0.8,bh,gbo,gqo0.6&sizes=10000,100000,300000,1000000&qpasses=32&leaf=16"
web Safari r9-safari-plummer "nbody.html?label=r9-safari-plummer&methods=bh0.7,gbo0.7,gqo0.8,bh,gbo,gqo0.6&sizes=10000,100000,300000,1000000&qpasses=32&dist=plummer&leaf=16"
web Safari r9-safari-frame "frame.html?label=r9-safari-frame&sizes=10000,100000,300000,1000000&methods=fbo0.7,fqo0.8&qpasses=32&leaf=16"
stamp "block end"
