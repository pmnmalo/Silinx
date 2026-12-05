In short:

- The Raspberry Pi Pico 2 runs CircuitPython too, its own firmware emulated, as the Pico does: New Project's and its
  Properties' Python Firmware, the MCP's `new_project` `runtime`.

In detail:

- **CircuitPython on the Pico 2 (#7038, phase 5):** Adafruit's CircuitPython 10.3.2 for the Pico 2 (MIT), pinned
  (`core/rp2040-firmware.js` `RP2350_FILES`, `rp2350File`), downloaded once by the local server, not shipped
  (THIRD-PARTY-NOTICES); the Pico 2's `runtimes` the Pico's; its node (`core/system-sim-rp2350-emu.js`) runs code.py on
  its CIRCUITPY drive with its folder's files, its console from "code.py output:" on, its traceback its error, its
  debugger as the Pico's; its starter code.py named for its board; docs/SYSTEMS.md.
- **The RP2350 for CircuitPython:** its BOOTSEL button released (QSPI_CSn read high), the XIP cache's maintenance
  writes, POWMAN's password through its aliases (#7038); LR as LDAEX's, LDA's, STLEX's and TT's register (Fixes #7209).
