In detail:

- **SOP balancing started by the levels of the right netlist (#6765):** when the wide multiplexers onto MUXF5 are kept
  for their size alone (not DEPTH_RULE.gain faster), the SOP balancing's trigger (`SOPB_RULE.levels`) reads the usual
  netlist's logic levels, not those of the MUXF netlist (`levelsNetlist` in synth-open-depth.js). The T80's MUXF5 levels
  had started a balancing that was 18 % faster by the estimate, took 10 % more slices and routed 9 % slower (21.85 ns
  against a 20 ns PERIOD). It now takes 1026 slices and routes 18.69 ns.
- **One delay model for the estimate and the packer (#6774, #6776, #6780):** `NET`, `CARRY` and `netDelay` are in a new
  module, path-delays.js. synth-open-path.js still exports `NET` and `CARRY`. `connectionCriticality` (fpga/pack.js)
  prices connections by their driver and fan-out and the carry chain by trce's arcs, as `criticalDelay` does. It kept
  the old 0.45 ns and carry costs, and no longer found the estimate's critical path.
