In detail:

- **HLS's late placement in seconds again on a long state (#7157):** #6996's pass (core/c-schedule-late.js) counted a
  cycle's multiplications and checked a cycle's path by scanning every operation of the state, for each cycle each
  operation was tried in: `sin` with four multiplier blocks took 54 s to generate where it took 2.3 s, `pow` minutes,
  and test/c-bind.test.js's `pow` 55 minutes on CI's macOS runner, which cut its part off at 90 minutes (#7150). Each
  cycle's operations and multiplications are now kept by cycle as operations move: `sin` 2.5 s, `pow` 9 s, their VHDL
  and Verilog byte for byte the same (with and without the blocks' limit, `sinf` too). Test: c-schedule-late (a state
  of 4000 cycles and 400 multiplications placed in seconds; 32 s before).
