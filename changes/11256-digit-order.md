In short:

- **The 7-segment displays of an example on a bare chip are in the right order:** digit 0 at the right, as on a board, so
  clock-fpga reads minutes at the left and seconds at the right. A bench already made keeps its order: make the project again,
  or move its displays.

In detail:

- **An FPGA example made with no board had its displays the wrong way round (#11256):** digit 0 at the left, so 01.03 read
  3 0 1 0. `core/chip-bench.js` places the highest digit at the left and digit 0 at the right; each keeps its label, its enable
  and its pins of the chip, and Try it's outputs keep their order.
