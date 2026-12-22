In detail:

- **Simulated boards for tests (#1830):** `scripts/rig/simulated.mjs` puts Arduinos, MicroPython Picos and ESP32s, and the Basys2
  and Nexys2 behind the programs the local server runs (the USB listing, arduino-cli, djtgcfg, adepttool's Python), so that
  Program All and the serial terminal's own code run with no hardware. A processor board runs what it was programmed with
  on Silinx's emulator; a board can answer wrong, answer nothing, be absent or hang. A serial session
  (`server/serial-monitor.js`) can end once it has what it waits for.
