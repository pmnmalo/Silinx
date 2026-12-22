In detail:

- **The plain connections run directly (#9262):** src/sim-direct.js gives a combinational process that copies a signal, a
  constant bit or a constant slice to another its write worked out once; the simulator runs it in place of its
  generator's turn (Simulator.runDirect), the same events, deltas, order, statistics and coverage, and by the interpreter
  while a debugger is on. new Simulator(design, { direct: false }), SILINX_SIM_INTERPRET=1 or
  globalThis.SILINX_SIM_INTERPRET = true: all by the interpreter.
  The ECP5 micro80 netlist's whole test bench: 81 and 87 s instead of 114 and 134 s (two runs each).
