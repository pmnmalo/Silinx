In short:

- **Memories written in 32 bits and read in 1, 2 or 4 on the Gowin:** the data written could go to the wrong bits of the block RAM, with no
  message; it now goes to the right ones. Also for an SDPB instantiated in the source, written in 16 or 32 bits and read in 8 or fewer. Not
  tried on a real board.

In detail:

- **The write data of a Gowin block RAM read in a narrower width (Fixes #10597):** nextpnr numbers an SDPB's write data pins by the read
  port's width, and so did not pass over every ninth pin as the chip does; the netlist Silinx gives it has the data in the right places
  (silinx-fpga's `gowin-write-data.js`). Checked on the routed design's pins, for each pair of widths, and in its simulation.
