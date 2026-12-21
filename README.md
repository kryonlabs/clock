# Clock

Clock runs as a standalone Ziran app and as a Werkzeug guest. Both use `src/Clock.tsx` and the same model for world clocks, alarms, stopwatch laps and countdown timers. Each host keeps its own private `clock.json`. On first use the guest reads an existing `stopwatch.txt` from its own storage.

From `../kryon/clock` in the SDK checkout, run `../../ziran/ziran install`, then `make -j1 check linux web android`. The Android build uses the SDK Android toolchain and produces `build/clock.apk`. The Android package is `org.kryonlabs.clock`.

Linux, Android and web package the same `build/clock.zx` image from `src/app.tsx`.
The Android host provides Clock's alarm scheduler. Linux and web explicitly
leave that service unbound and retain the existing in-app alerts while Clock
is open; it does not claim to schedule background alarms.

On Android the host schedules alerts with AlarmManager. Allow notifications and exact alarms when prompted. Dismiss a ringing alert in Clock or from its notification. The Android provider restores future alerts after a reboot and recalculates repeating alarms when the local time zone changes. On Linux and web, leave Clock open for in-app alerts. Widget colors apply to the Werkzeug home widget.

World clocks use the IANA names in the system `zone.tab` and transition times for 2025 through 2037. To update the table, run `python3 tools/zones.py` from this directory and format `src/zones.ts` with the SDK formatter. The React Native comparison uses an isolated, in-memory session. See the SDK's `tests/benchmarks/react-native/werkzeug` directory for commands.
