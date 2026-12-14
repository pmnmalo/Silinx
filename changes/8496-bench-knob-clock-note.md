In short:

- **The Spartan-3E and -3A Starter Kits' knob turns on the bench's Try it:** ↺ / ↻ beside it, a detent a click, as a
  circuit's encoder turns; pressed, it is ROT_CENTER.
- **Each FPGA's clock in the console:** when Try it first runs, a line per board says its clock and what its design uses
  that the run does not show, as the old Try it view's note under its board did.

In detail:

- **The bench's Try it keeps what the old view's board gave it (#8496):** the rotary encoder's knob drawn on the
  board's drawing (`knob` place of `web/js/emulator-s3e.js` and `emulator-s3a.js`, `knobPart` of
  `web/js/circuit-draw-board.js`), turned through the run's levels in time (`core/bench-emu-fpga-io.js` `knobSteps`, the
  MCP's `rot` control's); the clock and "not emulated" note moved out of the DOM to `core/fpga-note.js` (`fpgaNote`,
  the old view's note through it, and `fpgaNotes`), said once per FPGA as an information (Portuguese too), its serial
  port's lines no longer "not emulated" (its terminal shows them); the MCP's `try_it` gives the same lines in its
  result's `notes`. `BOARD_ART`'s `lcd` names the boards whose drawing writes their LCD. Tests: `test/fpga-note.test.js`,
  `test/mcp-try-it-board.test.js`, `test/ui/circuit-try-headless.test.js` (the Spartan-3E Starter Kit and the DE2-115:
  no old board mounted, the LCD, the serial terminal, the VGA monitor, the LEDs, the knob, the console line).
