In detail:

- **The XC3S1600E's bit database where nextpnr's chip database is built from (#10099):** Martijn Vervoort (Quiddle11) wrote
  the chip's entries, its layout, its LUTs, its block RAMs and its LVCMOS33 and LVCMOS25 pads, which Silinx's own
  measurements repeat; the other pad settings, the clock pads of the DCMs and the power model's figures are added.
  Its device description, the routing graph, is in `devices/`. `silinx-fpga build --part
  xc3s1600e-fg320-5` builds for it (any speed grade; the periods are the -4 grade's, within about 3 % of ISE's on the examples, not
  compared at -5), its files in the npm package. The 12 examples, placed and routed by Silinx, then given to ISE, pass its DRC with
  no warning, and its bitstreams are Silinx's, the headers apart.
