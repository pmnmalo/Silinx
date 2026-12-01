In short:

- **The T80 processor is back under its 20 ns clock in the open synthesis:** it no longer takes 1172 slices and
  21.85 ns. It now takes 1026 slices and 18.69 ns on the Basys2-250 (before #5698 and #6682: 1069 slices, 19.96 ns).

In detail:

- **SOP balancing started by the levels of the right netlist (#6765):** a deep design (more than SOPB_RULE's 16 levels
  of logic) gets the SOP-balanced mapping as a candidate. On the T80, the wide multiplexers onto MUXF5 were kept for
  their size alone: as fast by the estimate, 5.6 % fewer slices. Their MUXF5s counted as levels and started the SOP
  balancing. Its netlist was estimated 18 % faster and kept, but it took 10 % more slices and routed 9 % slower. Those
  levels are now the usual netlist's, unless the wide multiplexers were kept for speed (synth-open-depth.js
  `levelsNetlist`). The designs corpus records t80's new figures. The nightly of 2026-12-01 failed on t80's timing
  warning; its vtr-ch-intrinsics mismatch is the design's listed one.
- **The packer's criticality before placement on the estimate's model again (#6774, #6776, #6780):** fpga/pack.js
  `connectionCriticality` must find the same critical path as the estimate. It kept the estimate's old costs (0.45 ns a
  connection, the carry chain before #5698), and its test failed on every OS. Both now read the costs from one module,
  path-delays.js.
