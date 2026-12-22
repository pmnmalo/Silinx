In short:

- A synthesised or routed design's simulation (Simulate Post-… Model) runs faster: the ECP5 micro80's in about
  two thirds of the time.

In detail:

- **A netlist's connections simulated directly (#9262):** the processes that only connect a netlist's cells to its nets
  (a signal, a constant bit or a constant slice copied to another), half of a gate-level simulation's time, run without the
  interpreter, with the same events in the same delta cycles and order (`packages/silinx-hdl/src/sim-direct.js`); the
  debugger's breakpoints and steps and the coverage are as they were. The ECP5 micro80 netlist's whole test bench: 81 and
  87 s instead of 114 and 134 s (two runs each); the examples' own simulations take the same time as before. `SILINX_SIM_INTERPRET=1`
  runs everything by the interpreter, to tell whether a problem is the direct run's.
