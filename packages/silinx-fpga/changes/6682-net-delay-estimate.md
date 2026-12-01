In detail:

- **The estimate's connections by their driver and fan-out (#6682):** `pathEnds` and `criticalDelay` price a connection
  between slices at `NET.base + NET.perLog2 * log2(loads)` (0.47 and 0.08 ns) out of logic and `NET.ff` (0.85 ns) out of a
  flip-flop, where it was a fixed 0.45 ns. `NET` is exported. On the examples' routed critical paths, the estimate's mean
  error goes from -11.0 % to +0.6 %. The critical-LUT resynthesis takes the ends within 3 % of the worst (it took those tied
  with it), so a resynthesis the fan-out's differences hid is made again (an I2C sequencer: 128 LUTs, not 154).
