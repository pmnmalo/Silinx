In detail:

- **A Gowin dual-port block RAM (DPB, DPX9B) with both ports' output registers on, in words under 16 bits, routes on the GW1N-9C and the
  GW2A-18C (#9864):** port B's register is made of DFFRE / DFFCE flip-flops in the netlist given to nextpnr (`gowin-dual-port.js`), whose
  packer gave both ports' the same names and stopped; nextpnr corrected it in 6458893, after the package pinned.
