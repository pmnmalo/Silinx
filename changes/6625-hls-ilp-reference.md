In detail:

- **An exact reference scheduler for the HLS, to measure it (#6625):** `core/c-ilp-chain.js` schedules a state's
  operations as an integer linear program (the least latency; at the HLS's latency, the fewest registers' bits and
  multiplications a cycle), `core/c-ilp-modulo.js` a pipelined loop's iteration (the least II, then the fewest stages),
  on the same problem as `core/c-schedule.js` and `core/c-pipe-sched.js` (chaining within the clock, the multiplier
  blocks, the memories' ports, the recurrences, the exit); `core/c-ilp-lp.js` writes the program as CPLEX's LP text and
  `core/c-ilp-bb.js` solves small ones, our own branch and bound. The schedulers tell an optional `observe` what they
  scheduled (nothing they make changes). `scripts/hls-ilp-compare.mjs` compares them on the classic kernels
  (`test/hls-ilp/`: diffeq, fir, biquad, horner), the examples' and test designs' C and the HLS corpus; the results are in
  the review of optimality gaps, `docs/research/optimality-gaps/` (§2.7): the latency, II and depth optimal but in one
  case, 20 % to 34 % more registers' bits and some more multiplier blocks than needed (#6996, #6997, #6998, #6999).
  Only to measure: no part of the flow uses it.
