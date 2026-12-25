In detail:

- **The write data of a Gowin SDPB written in 16 or 32 bits and read in fewer than 16 on the chip's pins (#10597):** `gowin-write-data.js`
  leaves every ninth data pin open in the netlist given to nextpnr, which numbers them by the read port's width. Held to the chip's order of
  pins and to the source in simulation; no real board was tried.
