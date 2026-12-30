In short:

- **An older QEMU of Espressif's said:** an ESP32 run in one from before its release 20261109 has a warning: what its firmware
  receives while it boots can crash it there.

In detail:

- **A warning for an Espressif's QEMU older than 20261109 (#11695):** `simulate` says the release it found (`server/qemu-find.js`)
  and where a newer one is, and runs the bench as before. In those releases a byte that reaches the ESP32 while its firmware
  boots leaves a CPU interrupt raised (espressif/qemu#184), and the firmware can crash and restart again and again. The
  specification says so, in place of blaming the firmware's first second.
