In detail:

- **The open synthesis keeps a smaller netlist up to 2 % slower by its estimate (#6751):** DEPTH_RULE's slack was 1 %,
  less than the estimate's error between two candidates of one design, measured on the examples' and three deep designs'
  routed candidates. #370's round-robin arbiter keeps its LUT4 netlist again: 30 % fewer slices, faster once routed. The
  examples' netlists do not change.
