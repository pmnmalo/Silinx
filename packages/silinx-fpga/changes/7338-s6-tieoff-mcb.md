In detail:

- **A Spartan-6 output pad beside the memory controller tied as the others (#7338):** `fpga/s6/tieoffs.js`'s search for
  a pin's TIEOFF no longer goes through the memory controller's own wires (`IOI_MCB_*`). Before, an output pad beside
  an MCB (6 pads tied to 0 and 3 to 1 on the XC6SLX9 and on the XC6SLX16) took its constant from the MCB tile's TIEOFF,
  through a switch the bit database has no bits for and nextpnr's chip database leaves out. nextpnr then could not
  route it: the traffic example on the Mimas V2, its LED on N15 tied to 0, failed on every seed. Such a pad now takes
  a 0 from a free LUT and a 1 from its I/O tile's switch box, as every other pad does.
