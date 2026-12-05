In short:

- HLS: with few multiplier blocks, a state gives its blocks to the multiplications on the longest paths first, and
  takes fewer cycles where the order was the cause (a fixed-point state 5 cycles where it took 6).

In detail:

- **The blocks by priority (#6998):** when the device's multiplier blocks limit a state's multiplications
  (core/c-schedule.js's `mults`), the state was scheduled in the graph's order, so a cycle's blocks went to the
  multiplications met first. Now it is scheduled cycle by cycle (core/c-schedule.js's listStages): each operation whose operands
  are known is placed while its path fits the clock, and when more multiplications are ready than the cycle has blocks
  left, those with the longest path to the end of the state take them. A held operands' multiplication (#2273) waits, as
  before, a cycle more when its operands come late in their cycle, so their registers' multiplexers are within the
  clock; the schedule without that cycle is tried too and kept when its path is within the clock and it is shorter.
  Against #6625's exact scheduler: the corpus's `cpp_ap_fixed` 5 cycles where it took 6 at 5 ns with one block, diffeq's
  iteration 17 where 18 at 10 ns with one, a double multiplication with 4 blocks 88 states and 86 cycles where 89 and 87; the others, the
  bits held and the pipelines unchanged. Horner's rule keeps its cycles: the exact model leaves out the held operands'
  multiplexers, its optimum's paths over the clock. Research review §2.7 updated, with #6997's finding (the
  multiplications a cycle spread to the optimum left the device's blocks as they were). Tests: c-schedule-list (a
  hand-made state, 3 cycles where the graph's order took 4; with blocks enough the earliest schedule; the kernels
  against the exact latency; co-simulated in VHDL and Verilog with no warning and none in the report), c-ilp, c-bind.
