In short:

- **Tang Primer 25K:** a memory written in 32 or 36 bits and read in fewer no longer stops Place & Route. Not tried on a real board.

In detail:

- **Block RAMs of two widths on the GW5A (Fixes #10630):** a memory written in 32 or 36 bits and read in fewer is made of two block RAMs of
  half the width, a flip-flop and a LUT for each bit read choosing between them (silinx-fpga's `gowin-mixed-widths.js`), where nextpnr stopped
  with "The fix for SDP when ports A and B have different bit widths has not yet been implemented". An SDPB of the source with signals on its
  BLKSELB is an error that names it and says what to do.
