In detail:

- **nextpnr-s3e's timing export keeps the pads' wires from before #11024:** the lower figures go with what a wire crosses, which nextpnr's
  chip database does not have; alone they take its delays further from ISE's (154 connections of 10,703 more than 0.3 ns off, 147 with the
  earlier ones). The crossings on its PIPs would give 92, but double the databases: left for its C++ (#11088). Test: nextpnr-s3e.
- **It has a SLICEM's delays too (`sliceM`):** nextpnr's generator kept a copy of them by hand, in which the two from a LUT's pin into the
  carry chain alone had stayed at 1.162 and 1.131 ns for 0.953 and 0.888 (#11021).
