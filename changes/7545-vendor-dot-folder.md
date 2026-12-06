In short:

- With Silinx running on your computer, a Raspberry Pi Pico, a micro:bit or an ESP32 (its JSPI MicroPython) on the
  bench runs in Emulate Bench again: their firmware, downloaded once, was answered as not found.

In detail:

- **The downloaded firmware served from ~/.silinx (#7545):** `/vendor/rp2040/<file>`, `/vendor/microbit/<file>` and
  `/vendor/micropython-jspi/<file>` sent the file kept in Silinx's folder (`~/.silinx/…`) with `res.sendFile` of its whole
  path, which Express refuses (a 404) for a path with a dot-folder in it; so Emulate Bench with a Pico said the RP2040's
  firmware could not be read on the local server, though it was downloaded. Each is now sent from its folder as the root
  (`sendKept` in server/asset-routes.js). Tests: asset-routes (a file kept under a `.silinx` folder served, a name that is
  none still a 404).
