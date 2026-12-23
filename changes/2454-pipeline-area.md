In short:

- **Silinx HLS**: a loop with its own `PIPELINE` over partitioned arrays is unrolled as far as half of the device's LUTs, so
  loops of `float` operations run in fewer cycles on a device with room.

In detail:

- Silinx HLS: a loop on which the source writes `PIPELINE` is unrolled over its partitioned arrays' memories as far as half the
  device's LUTs, the whole module's (its sub-modules and its region's processes with it), no longer only to twice the LUTs it takes
  without. Over that half, or over the device's multiplier blocks, every loop goes back to the limit of twice the LUTs, with a warning that
  gives the figures. The loops pipelined automatically, and a source with no device known, keep that limit (#2454).
