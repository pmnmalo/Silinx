In short:

- A combinational loop with no delay in Verilog stops the simulation with an error, instead of hanging it.

In detail:

- **A zero-delay loop in Verilog stopped (#9586):** continuous and blocking assignments that wake each other for ever
  (`assign a = en & ~b; assign b = a;`) never ended the time step: their writes start no delta cycle, the only thing the delta
  cycle limit counted. The rounds of processes woken in one delta cycle now have a limit too, 1,000,000 (a hundred times
  the delta cycles', so that a long chain of gates or a test bench's many messages at one time are no loop), with the same
  error: `delta cycle limit (1000000) exceeded at 5 ns: combinational loop?`. An exercise's submission with such a loop is
  graded Time Limit Exceeded by it. VHDL's loops and those of non-blocking assignments stop after 10,000 delta cycles, as before.
