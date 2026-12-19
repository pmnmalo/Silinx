In short:

- **A board's LEDs, switches, buttons and display are pins on the bench:** every I/O of an FPGA board that Show inside
  points at is now a pin, always drawn with a short lead to its place, so an oscilloscope, a probe, an LED or any part can
  be wired to it; Check says a design's output wired against a part's output.

In detail:

- **An FPGA board's own I/O as pins of its bench part (#8931):** each LED, switch, button, display line and anode, clock,
  VGA, PS/2 and serial port pin of the 42 boards drawn with their chip is a pin (LED0, SW3, BTN0, MCLK, SEG0…) on the grid
  point nearest its place on the board, a gold lead to that place, numbered after the connectors' pins, never in a
  breadboard's hole under the board. A wire to it is the design's port there, as a connector's pin: the bench's run and
  Try it carry an output to the circuit (a scope on LED0 sees `led<0>`) and a part's level to an input. Check Circuit and
  Check Bench say a design's output on a net a part's output, the supply or another output drives, with the nets' own
  "Short circuit" messages. The places are the drawings' own, coded into `core/circuit-boards.js` by `node
  scripts/board-io-points.mjs` and checked against them; `edit_circuit` wires to them by name (`F1.LED0`). Trying the
  bench, a click on a board's control goes through its pin and lead to the control.
