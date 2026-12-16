#!/usr/bin/env bash
# One JSON line of system state, for the scaling ramp (bench/src/bin/scale.rs calls it before every size step):
# memory in use and free, the kernel's memory-pressure level (1 normal, 2 warning, 4 critical), swap in use, CPU load
# (sum of %CPU over processes, 100 = one core), GPU utilisation (IOAccelerator "Device Utilization %"), GPU memory
# in use, and the thermal state (0 nominal .. 3 critical). Exit status 3 if memory pressure or temperature is risky.
d=$(cd "$(dirname "$0")" && pwd)
[ -x "$d/thermal" ] || swiftc -O -o "$d/thermal" "$d/thermal.swift" 2>/dev/null
page=$(sysctl -n hw.pagesize); total=$(sysctl -n hw.memsize)
vm=$(vm_stat)
pg() { echo "$vm" | awk -v k="$1" '$0 ~ k {gsub("\\.","",$NF); print $NF}'; }
free=$(( ( $(pg "Pages free") + $(pg "Pages speculative") ) * page ))
avail=$(( free + ( $(pg "Pages inactive") + $(pg "Pages purgeable") ) * page ))
press=$(sysctl -n kern.memorystatus_vm_pressure_level)
swap=$(sysctl -n vm.swapusage | awk '{print $6}')
cpu=$(ps -A -o %cpu= | awk '{s+=$1} END {printf "%.0f", s}')
gpu=$(ioreg -r -d 1 -c IOAccelerator | grep -o '"Device Utilization %"=[0-9]*' | head -1 | cut -d= -f2)
gmem=$(ioreg -r -d 1 -c IOAccelerator | grep -o '"In use system memory"=[0-9]*' | head -1 | cut -d= -f2)
therm=$("$d/thermal")
printf '{"time": "%s", "mem_total_gb": %.1f, "mem_available_gb": %.1f, "mem_pressure": %s, "swap_used": "%s", "cpu_pct": %s, "gpu_util_pct": %s, "gpu_mem_gb": %.2f, "thermal": %s}\n' \
  "$(date +%H:%M:%S)" "$(echo "$total/1e9" | bc -l)" "$(echo "$avail/1e9" | bc -l)" "$press" "$swap" "$cpu" "${gpu:-null}" "$(echo "${gmem:-0}/1e9" | bc -l)" "$therm"
# risky: pressure warning or worse, under 16 GB available, or thermal serious or worse
if [ "$press" -ge 2 ] || [ "$therm" -ge 2 ] || [ $(( avail / 1000000000 )) -lt 16 ]; then exit 3; fi
