In short:

- The BBC micro:bit v2: a processor board of its own (New Project's Board Type micro:bit). Its MicroPython runs with its
  `microbit` module: its display, its buttons A and B, its edge connector's pins and Image. Emulate draws it, its
  display lit by the program and its buttons pressed by a click.

In detail:

- **The micro:bit v2, its node and its MicroPython (#6646, phase 1):** the board `microbit-v2` (nRF52833, 64 MHz,
  3.3 V; its edge connector's pins P0…P16, P19, P20) in MCU_BOARDS (core/system-doc.js), its node kind `mcu:nrf52`
  (core/system-kinds.js), on the ESP32 node's engine. MicroPython's WebAssembly port runs it, guarded as the ESP32's
  (#6323), a line 1 µs. Its pins' names and its modules are chosen by the node: core/esp32-engine.js names its pins by
  the board's prefix, and core/esp32-python.js's prelude adds the micro:bit's own.
  - `microbit` (core/microbit-python.js): `pin0`…`pin20` (digital, analog on P0…P4 and P10, PWM, pulls, touch on P0…P2),
    `button_a` and `button_b` on P5 and P11 (pressed 0; `is_pressed`, `was_pressed`, `get_presses` counted by their
    falling edges), `display` (`show`, `scroll` in the micro:bit DAL's own 5×5 font, `set_pixel`, `get_pixel`,
    `clear`, `on`, `off`; `wait=False` animations by a timer), and `Image` with its 64 built-in images and its
    operations. Also `sleep`, `running_time`, `temperature`, `scale`, `panic` and `reset`. The display's columns' pins
    (P3, P4, P6, P7, P10) are refused while the display is on.
  - The node (core/system-sim-nrf52.js): its display's 25 LEDs its outputs `LED00`…`LED44`, their brightness kept; its
    fidelity notes; the console's line `micro:bit <id>: MicroPython …`.
  - The guard's refusal no longer names the ESP32 (`a MicroPython node's program reaches no JavaScript…`).
- **Its Board project:** New Project's Board Type micro:bit, its starter `microbit/main.py` (a heart beating on its
  display), its memory (128 KiB of RAM), its sources (`.py`, no drawing yet). Emulate draws it
  (web/js/emulator-microbit.js): its display lit by the run, buttons A and B held by a click, its edge connector's pins.
  The Circuit editor's part `microbit-v2` has its edge's pins 0.1 inch apart, as a breakout has them, with its Part
  info, so its System goes onto its bench. A first drawing: phase 2 draws the real board.
- **The MCP:** `list_devices`, `new_project` (`board: microbit-v2`), `list_examples`' Board Type `nrf52`, `simulate` (its
  display's LEDs; its buttons by `controls` on P5 and P11). Docs: docs/SYSTEMS.md, The micro:bit. Portuguese.
- Tests: system-sim-nrf52 and mcp-microbit (new); the UI test microbit (New Project, Emulate, Portuguese); the board
  lists of processor-board, mcp-processor, system-doc, system-kinds, source-types, kind-conditions, circuit-boards,
  mcp-circuit, hex-colours and the UI test processor-board; mcp-system-esp32 and the UI test system-esp32 (the guard's
  words).
