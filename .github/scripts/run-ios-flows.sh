#!/bin/bash
# Run the Maestro flows on the booted simulator ($UDID), and once more if the simulator freezes.
# A freeze leaves a step stuck as RUNNING. A real test failure is recorded as FAILED and is never retried.
set -u

has_status() {
  grep -rqE --include=commands.json "\"status\" *: *\"$2\"" "$1" 2>/dev/null
}

# In frozen runs the simulator's push notification service was reconnecting in a tight loop.
# The app does not use push notifications, so turn the service off.
stop_push_service() {
  xcrun simctl spawn "$UDID" launchctl disable system/com.apple.apsd || true
  xcrun simctl spawn "$UDID" launchctl bootout system/com.apple.apsd || true
  sleep 5
  echo "Push service after stopping it (no line below means it is off):"
  xcrun simctl spawn "$UDID" launchctl list | grep -w com.apple.apsd || true
}

run_flows() {
  xcrun simctl bootstatus "$UDID" -b &&
    stop_push_service &&
    xcrun simctl install "$UDID" build/Build/Products/Release-iphonesimulator/*.app &&
    maestro --device "$UDID" test .maestro --test-output-dir "$1"
}

run_flows maestro-output/attempt-1 && exit 0

if has_status maestro-output/attempt-1 FAILED || ! has_status maestro-output/attempt-1 RUNNING; then
  exit 1
fi

echo "::warning::The iPhone simulator froze during the tests. Restarting it and running them once more."
xcrun simctl shutdown "$UDID" || true
xcrun simctl erase "$UDID" || exit 1
xcrun simctl boot "$UDID" || exit 1
run_flows maestro-output/attempt-2
