In detail:

- **Free signals (#8774):** `toVerilog` writes no initial value for a design's `free` signals (Verify's compositional
  proofs: an abstracted instance's registers), as for the signals a primitive drives.
