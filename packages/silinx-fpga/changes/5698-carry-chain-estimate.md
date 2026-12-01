In detail:

- **The estimate of a path through a carry chain (#5698):** `CARRY` (src/synth-open-path.js), from trce's arcs of the
  Spartan-3E's slice (src/fpga/timing.js): a LUT into its MUXCY 0.40 ns, a stage 0.06, the chain left 0.44 more, a LUT into
  its XORCY 0.50, the carry in from logic 1.0 (before: 0.25, 0.12, none, 0.15, 0.12 or 0.46). The synthesis's choices made on
  it (the comparisons as logic, the speed mappings, carry-select) follow the routed result: lock at Speed 11.68 -> 9.77 ns.
