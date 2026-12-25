In short:

- **ECP5 and iCE40: no pin is driven that the design does not name.** An output buffer placed by hand (`OBZ`, `BB`, `SB_IO`…) on a net inside the design, not on a port, was built
  on a free pin of the FPGA and drove it, with no message: what a board has on that pin could be damaged. It is now an error, on the MachXO2 too, which used one output pin too
  many: connect the buffer's pad to a port of the top module.

In detail:

- **A pad primitive on an internal net (#10835):** `runFlow`'s Place & Route stops before nextpnr with "a pad cell is on no port of <t>: u (TRELLIS_IO)…", the first three instances named, on
  the ECP5, the MachXO2, the MachXO3 and the iCE40. The other families stopped already.
