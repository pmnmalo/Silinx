In short:

- **Spartan-6:** RAMs written on the clock's falling edge, a clock sent to a pin and two clocks are implemented; a clock made by the
  design's logic (gated, divided) stops Place & Route with the reason and what to write instead.

In detail:

- **The falling edge of a RAM's clock on the Spartan-6 (#9905):** a LUT RAM, a shift register and a block RAM's port invert their clock
  in their own site, no LUT (Place & Route stopped: the clock had no route to one). A LUT RAM's read and write are timed, half a
  period between the two edges: a design's minimum period may be longer than the one reported before (micro80-fpga on the Mimas V2,
  10.72 ns instead of 10.13, the same routing), and the fastest of the three placements is chosen with them.
- **A clock read as data (#9905)**, by a LUT or a pin, is read before its global buffer.
- **Two clocks (#9905):** a clock input without a pin in the constraints file takes a clock pin whose global line reaches the whole
  device in Silinx's bit database, not the first one.
- **A clock made by the logic, or on a pad that is no clock pin (#9905),** is refused at the first placement, saying which and why.
  Tests: s6-inverted-clocks, s6-clock-lines, s6-hard.
