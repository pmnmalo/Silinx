In detail:

- **The XC3S1600E's bit database where nextpnr's chip database is built from (#10099):** Martijn Vervoort (Quiddle11) wrote
  the chip's entries, its layout, its LUTs, its block RAMs and its LVCMOS33 and LVCMOS25 pads, which Silinx's own
  measurements repeat; the other pad settings, the clock pads of the DCMs and the power model's figures are added.
  Its device description, the routing graph, is in `devices/`. The part is not offered yet (`S3E_NOT_OFFERED`), by the
  command line either, and its files are not in the npm package.
