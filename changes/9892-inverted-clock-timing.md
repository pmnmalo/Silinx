In short:

- On the Spartan-3E and the Spartan-6, the timing with the Silinx toolchain no longer says "All constraints were met." when
  some paths were not timed: it names the clocks. A clock inverted in a LUT is timed as the same clock.
- On the Spartan-3E, a small RAM written on the falling edge is faster: its slice inverts the clock, with no LUT.

In detail:

- **The timing of an inverted clock, and of unrelated ones (#9892):** a clock inverted in a LUT (as for a RAM written on the
  falling edge) is timed as the same clock half a period later, with its delay; the console names each pair of clocks with
  paths between them that were not timed, instead of saying that all constraints were met.
- **A LUT RAM written on the falling edge (#9892):** on the Spartan-3E its slice inverts the clock, as for the flip-flops: no
  LUT, no delay on its clock (5.38 ns instead of 11.6 for a 16x1 RAM), and a dual-port one, which failed to route, is implemented.
- **A Spartan block RAM with one port unused (#9892):** its paths are checked against its clock, not against the constant on
  the unused port. micro80-fpga on the Mimas V2, said to meet its 100 MHz, does not (10.128 ns): the warning says so (#9940).
