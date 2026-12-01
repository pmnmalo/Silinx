In short:

- **Speed's synthesis on the Spartan-3E prices carry chains as they route:** lock and the stopwatch keep the faster of their
  netlists at Optimization Speed (lock 11.68 -> 9.77 ns, the stopwatch 11.04 -> 8.26 ns on the Basys2-250).

In detail:

- **The open synthesis's estimate of a path through a carry chain (#5698):** `CARRY` in
  packages/silinx-fpga/src/synth-open-path.js, each cost from trce's arcs of the Spartan-3E's slice (fpga/timing.js): a
  LUT into its MUXCY 0.40 ns after the LUT (Topcyf, Topcyg), a stage of the chain 0.06 (Tbyp a slice of two), the chain
  left for logic or another slice's flip-flop 0.44 more (Tcinxb), a LUT into its XORCY 0.50 (Topx, Togy), the chain's carry
  in from logic 1.0 (Tbxcy, Tbxxor); before, 0.25, 0.12, nothing, 0.15 and 0.12 or 0.46. The choices made on the estimate
  (the comparisons as logic, the speed mappings, carry-select) now follow the routed result: lock's carry netlist was
  rated 10.07 ns and kept over its comparisons as logic (10.72), routed 11.68 against 9.77; now 11.39 and 10.18. Measured
  on the examples on the Basys2-250 and the Nexys2-1200 (Fast and Speed, nextpnr's routing, Silinx's static timing): the
  estimate's mean error -12.2 % -> -11.4 % (its remaining bias the generic nets', 0.45 ns against 0.66 routed on the
  critical paths), lock's at Speed -14 % -> -2 %; a 128-bit adder on one chain +56 % -> -10 %. The 96-bit subtractor of
  test/carry-select.test.js keeps its one chain (its segments 9.6 % faster routed for 24 % more slices). Tests:
  synth-carry-delay (the costs against trce's arcs, small netlists, lock's choice), synth-open, carry-select,
  synth-goal, slice-estimate.
