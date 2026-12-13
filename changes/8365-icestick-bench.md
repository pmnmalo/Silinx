In short:

- **The iCEstick on the bench:** a project on the iCEstick (or the iCEstick + VGA) has the board on its bench, drawn as the
  real board, with its LEDs lit by Try it and its chip wired under Show inside, where before it had the bare chip.

In detail:

- **The iCEstick a part of the bench (#8365):** `fpga-icestick` and `fpga-icestick-vga` (`core/circuit-boards.js`): its J1
  and J3 along its long edges (J3 9 pitches under J1, 8.65 on the board), its Pmod J2 upright between them, each pin its
  FPGA's, its 3V3 and GND the breadboard's power; the + VGA the same board, its VGA on a breadboard. Drawn as the Board
  Emulator's board alone (its LEDs D1..D5 its places). Show inside wires its iCE40HX1K to its oscillator, its UART, its
  LEDs and its IrDA transceiver (`core/board-chip-ice40.js`). An iCEstick bench made before, holding its chip (#8174), is
  still tried on its board. `test/board-drawn-parts.test.js` no longer lists it as a gap.
