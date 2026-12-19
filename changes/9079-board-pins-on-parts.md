In short:

- **A board's own I/O pins on its parts' pins:** on the bench, an FPGA board's LEDs, switches, buttons, display, clocks,
  VGA and PS/2 pins are drawn exactly on the part's own pin (Show inside's gold point), with no second pin and no lead
  beside it; a wire (an oscilloscope's, an LED's) ends right on the part's pin, and a saved wire on one is moved with it.

In detail:

- **An FPGA board's own I/O pins exactly on its parts' pins (#9079):** `core/circuit-boards.js` `ioPins` places each pin
  on its point of the board's drawing (off the grid, to a hundredth of its step) instead of the nearest free grid point
  with a gold lead to it (#8931); the lead is gone (`web/js/circuit-draw-board.js`). A wire's end may be off the grid on
  such a pin: `normalizeCircuit` keeps it, `pointOf` (`edit_circuit`) takes it, the editor snaps a wire's end to such a
  pin within half a step, and an orthogonal wire is routed from the grid point nearest it. A saved wire's end on the
  grid point the pin had before is moved onto the pin as the circuit is read (unless another pin is there). Pins closer
  together than a pin (an RGB LED's three legs on the Cmod A7, the STEP-MXO2, the OrangeCrab) are drawn smaller, each
  still on its own leg. All 52 boards checked: every pin on its part's point, none covered or overlapping.
