In detail:

- **DEPTH_RULE's slack 2 % (#6751):** a candidate netlist 5 % smaller (in LUTs or slices) is kept when it is at most 2 %
  slower by the estimate, where it was 1 %. The examples' candidates and those of three deep designs, placed and routed
  (nextpnr, Speed): when two candidates' estimates are within 2 % of each other, the estimate orders them right in 55 pairs
  of 132 (from 2 to 5 % apart, 52 of 63). The smaller candidates 1 to 2 % slower by the estimate routed 3.6 % faster on
  average; those 2 to 3 % slower routed 1.6 % slower. #370's round-robin arbiter keeps its
  LUT4s again (80 slices instead of 114, 8.91 ns routed instead of 9.13). The examples' netlists are the same at Fast and
  at Speed, on the Basys2-250 and the Nexys2-1200.
