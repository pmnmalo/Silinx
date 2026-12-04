In short:

- **The micro:bit's compass:** `compass` (`heading`, `get_x`, `get_y`, `get_z`, `get_field_strength`, `calibrate`) in its
  emulation, its field set by three sliders under the board in Emulate, its heading said there.

In detail:

- **The compass (#7097):** the micro:bit's sensors `MAG_X`, `MAG_Y`, `MAG_Z` (nT, ±100000; at rest a field of 44 µT dipping
  52°, the logo to the north; `core/microbit-sense.js`), its heading tilt-compensated with the accelerometer (`headingOf`:
  the field's horizontal part against the logo's direction, degrees clockwise from the north). `microbit.compass`
  (`core/microbit-python.js`): `get_x`, `get_y`, `get_z`, `get_field_strength`, `heading`, `calibrate` (at once, no game on
  the display), `is_calibrated`, `clear_calibration`. Emulate: the compass's three sliders and its heading under the board;
  the MCP: `simulate`'s `controls` set them, its board's line says the field and the heading (`server/mcp-system-sim.js`).
  Docs (SYSTEMS.md). Portuguese. Tests: microbit-compass (new: the heading against rotation matrices, pitched and rolled,
  the program's reads, the emulated board), system-sim-nrf52, mcp-microbit, UI microbit.
