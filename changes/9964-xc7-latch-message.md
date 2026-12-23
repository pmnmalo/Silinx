In short:

- On the 7-series a design with a latch is refused with a message that names the latch's signal and its line.

In detail:

- **A latch on the 7-series (#9964):** the Silinx toolchain cannot place one yet, and Place & Route stopped on nextpnr's "no BELs
  remaining to implement cell type 'LDCE'". It now stops before nextpnr, says that the design has a latch, for which signal and
  at which line of the sources, and how a latch is avoided.
