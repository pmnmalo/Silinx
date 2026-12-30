In short:

- Sipeed Tang boards: a sum with a signal as its carry in (`a + b + cin`) no longer comes out one too high, sometimes, on the chip.

In detail:

- **A carry in from the logic on the Gowin (#11824):** nextpnr 0.11.825 begins such a chain with an adder cell whose carry out also
  depends on an input it leaves open. Silinx corrects that cell in the routed design, before the bitstream and the simulation model
  are made, as nextpnr does since 6030081. The example micro80-fpga has one such chain on four Tang boards; its references were made
  again with Apicula 0.32. No real board was tried. Test: gowin-carry-in.
