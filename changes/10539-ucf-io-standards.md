In short:

- **The Spartan boards' pins at their real voltage:** a new constraints file (UCF) gives each pin its board's I/O standard,
  nearly always LVCMOS33. Without one, ISE and the Silinx toolchain build the pin at 2.5 V. A new project's bitstream, pad
  delays and estimated power change with it. Your existing files stay as they are.

In detail:

- **A new UCF has the board's I/O standard on every pin the board describes (#10539)**: a new project's, a bench device's,
  Auto-assign from Board's on an empty file, Update Constraints' and `silinx ucf`'s, on the fourteen boards of the Spartans
  (the Atlys's buttons and SW7 LVCMOS18, the Spartan-3E Starter Kit's switches and LEDs LVTTL).
- **An existing UCF is not changed on its own (#10539).** A pin added to a file whose pins have no standard gets none either,
  so no bank mixes 2.5 V and 3.3 V; added to one that has them, it gets the board's. A standard you picked is kept. A pin the
  board does not describe gets none: beside pins that have theirs Implement Design refuses the bank, and now says that the pin
  has no I/O standard, that it is taken as LVCMOS25, and the line to write.
- **The examples' UCFs have them too (#10539)**, and the lab of `gates-fpga` says so in the line to add. An example on a chip
  with no board leaves out a standard the chip's family does not have.
- **ISE's `Place:838` on the Atlys is expected (#10539)**: isqrt-fpga, micro80-fpga and selftest-fpga use its eight switches, SW7 at
  1.8 V and the others at 3.3 V, and ISE warns of a bus with two I/O standards. The board is so; the ISE tests expect the line.
