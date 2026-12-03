In short:

- The micro:bit drawn as the real board, from its assembly drawing, in Emulate and in the Circuit editor (plugged into
  an edge connector's breakout there).
- Its sensors: its accelerometer and its gestures, a shake, its touch logo, the light level and the temperature, set by
  Emulate's controls under the board and by the MCP's simulate, and read by its program.

In detail:

- **The micro:bit's drawing (#6646, phase 2):** web/js/emulator-microbit-art.js draws the board's front from the
  micro:bit's assembly drawing, 51.6 × 42 mm at 8 pixels a millimetre (#5636): its black PCB and light grey flashes, the
  A and B triangles, the gold touch logo, the microphone's hole and LED, the USB socket's holes, the 5 × 5 LEDs 4 mm
  apart, buttons A and B and the holes outside them, the edge connector's rings, strips and notches. Its colours are CSS
  variables (`--mb-…`), and it has no hex colour of its own. Emulate lights each LED at its brightness (0 to 9) and holds
  the touch logo by a press. The Circuit editor's part `microbit-v2` draws it plugged into an edge connector's breakout,
  each pin of the part on a pin of the drawing (its BOARD_ART: 412.8 × 384).
- **Its sensors:** core/microbit-sense.js holds the sensors (`ACCEL_X`, `ACCEL_Y`, `ACCEL_Z` in mg, `SHAKE`, `LOGO`,
  `LIGHT`, `TEMP`), their ranges and resting values, and the gesture with the micro:bit DAL's thresholds.
  - The node (core/system-sim-nrf52.js `setSense`) hands them to its engine (core/esp32-engine.js), which keeps the
    gesture and those made since the program's reads.
  - `microbit` gains `accelerometer` (`get_x`… `get_strength`, `set_range`, `current_gesture`, `is_gesture`,
    `was_gesture`, `get_gestures`) and `pin_logo`; `display.read_light_level()` and `temperature()` now read the
    sensors.
  - The emulated board (core/system-emu-microbit.js) has them as inputs, with its state: brightness, sensors, gesture.
  - Emulate's controls under the board: three sliders, the gesture, Shake, the light and the temperature.
  - The MCP's simulate `controls` (core/system-controls.js) sets them, and its board's line says them
    (server/mcp-system-sim.js).
- Docs: docs/SYSTEMS.md, The micro:bit. Portuguese.
- **test/mcp-esp32-c3-s3:** list_devices' C3 and S3 lines found by their content, not as its last two (the micro:bit's
  after them since phase 1; Fixes #7047).
- Tests: web-markup-interpolations (the drawing's parts, `mb…`); system-sim-nrf52 (the gestures at their thresholds, the sensors read, a shake waited for), mcp-microbit (the
  sensors by `controls`, the board's line, a value refused), the UI test microbit (the sensors' controls, the logo, the
  colours, the Circuit editor's part and its Part info, Portuguese), hex-colours.
