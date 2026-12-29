In short:

- **A schematic's HDL block may drive an output that the rest of the sheet reads**: the VHDL made of it did not compile in VHDL-93.

In detail:

- **An HDL block and an output port that is read (#11588):** where a block's text drove the output port `q` and a gate or an instance read
  it, or the block read an output that a gate drove, the schematic's VHDL read the port, which VHDL-93 does not allow. The port now goes
  through a signal, `q_int`, as with no block, and the block's text names it where it named `q`, its lines kept. Two blocks that each drive
  bits of a port that is read, by pins of their own, no longer make two drivers of it. A text that reads the output it drives itself is
  still refused, at its line; the Verilog, an `inout` port and a port that nobody else reads are as before.
