In short:

- **Spartan-6:** RAMs written on the clock's falling edge, a clock sent to a pin and two clocks are implemented; a clock made by the
  design's logic (gated, divided) stops Place & Route with the reason and what to write instead.
- **Spartan-6:** the minimum period of a design with a LUT RAM was reported too short: the paths through the RAM were left out.

In detail:

- **The falling edge of a RAM's clock on the Spartan-6 (#9905):** a LUT RAM, a shift register and a block RAM's port invert their clock
  in their own site, no LUT (Place & Route stopped: the clock had no route to one).
- **A LUT RAM's paths timed on the Spartan-6 (#9905):** its read and its write, on either edge, were in no path: the minimum period
  reported was too short, and a constraint could be said met when it was not. micro80-fpga on the Atlys: 8.38 ns reported, 10.92 by
  ISE on the same routing, 11.16 with the RAM's paths. The fastest of the three placements is now chosen with them: 8.68 ns there,
  9.49 on the Nexys3 (8.22 reported before), 10.72 on the Mimas V2 (10.13), 11.06 on the EDGE Spartan 6 (10.08).
- **A clock read as data (#9905)**, by a LUT or a pin, is read before its global buffer.
- **Two clocks (#9905):** a clock input without a pin in the constraints file takes a clock pin whose global line reaches the whole
  device in Silinx's bit database, not the first one.
- **A clock made by the logic, or on a pad that is no clock pin (#9905),** is refused at the first placement, saying which and why.
  Tests: s6-inverted-clocks, s6-clock-lines, s6-hard.
