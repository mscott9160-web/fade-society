#!/bin/bash
# Run the Maestro flows on the booted simulator ($UDID), and once more if the simulator freezes.
# A real test failure is recorded with an error message and is never retried. A freeze leaves
# a step stuck as RUNNING, or FAILED with an empty error.
set -u

has() {
  grep -rqE --include=commands.json "$2" "$1" 2>/dev/null
}

# The build and the first simulator boot leave the Mac overloaded, and steps then time out or
# freeze. Wait until the load stays low for a minute, but start anyway after 10 minutes.
wait_for_calm() {
  local calm=0 load
  for _ in $(seq 40); do
    load=$(sysctl -n vm.loadavg | awk '{ print int($2) }')
    if [ "$load" -lt 10 ]; then calm=$((calm + 1)); else calm=0; fi
    if [ "$calm" -ge 4 ]; then
      echo "The Mac is calm (load $load)."
      return 0
    fi
    sleep 15
  done
  echo "::warning::The Mac was still busy after 10 minutes (load $load). Running the tests anyway."
}

run_flows() {
  xcrun simctl bootstatus "$UDID" -b &&
    wait_for_calm &&
    xcrun simctl install "$UDID" build/Build/Products/Release-iphonesimulator/*.app &&
    maestro --device "$UDID" test .maestro --test-output-dir "$1"
}

# Swiping on Profile came just before three freezes. Check it separately from the main tests,
# with swipes on Explore as a comparison. This warns instead of failing the job.
check_profile_scroll() {
  maestro --device "$UDID" test .maestro/diagnostics/scroll.yaml \
    --test-output-dir maestro-output/scroll-check ||
    echo "::warning::The scroll check did not pass. See scroll-check and host.log in ios-results."
}

# Record how busy the Mac is, to help explain a freeze.
mkdir -p maestro-output
while true; do
  date -u
  top -l 1 -n 12 -o cpu -stats pid,command,cpu,mem 2>/dev/null
  sleep 15
done >maestro-output/host.log &
MONITOR=$!
trap 'kill "$MONITOR" 2>/dev/null' EXIT

report_retried_tap() {
  if [ -n "$(find maestro-output -name '00-messages-tap-ignored*' -print -quit)" ]; then
    echo "::warning::The app ignored the first tap on Messages and the test tapped again."
  fi
}

if run_flows maestro-output/attempt-1; then
  report_retried_tap
  check_profile_scroll
  exit 0
fi

if has maestro-output/attempt-1 '"message" *:' ||
  ! has maestro-output/attempt-1 '"status" *: *"(RUNNING|FAILED)"'; then
  exit 1
fi

echo "::warning::The iPhone simulator froze during the tests. Restarting it and running them once more."
xcrun simctl shutdown "$UDID" || true
xcrun simctl erase "$UDID" || exit 1
xcrun simctl boot "$UDID" || exit 1
run_flows maestro-output/attempt-2
