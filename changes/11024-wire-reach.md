In short:

- Spartan-3E: the pads' setup, hold and clock to pad are nearer ISE's; the minimum periods stay as they were, but for a few designs.

In detail:

- **The delay of a wire that crosses a block RAM's or the DCMs' column, turns at the die's edge, or is long (#11024):** nearer ISE's, in the
  timing report and in the post-route simulation (silinx-fpga's changelog has the figures). Of the examples on four boards, three
  periods change: uart-fpga's on the Basys2-100 (6.261 to 6.345 ns, ISE 6.612) and on the XC3S500E (by 3 ps), and micro80-fpga's on the
  Basys2-100 (11.500 to 11.613, ISE 11.364).
