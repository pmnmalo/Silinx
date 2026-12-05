In detail:

- **An ASM chart's chip run by its own engine (#7194, part of #7189):** as a state diagram's, an ASM chart's module placed
  on a bench runs by `core/asm-sim.js`'s engine (`core/circuit-live-model.js` asmChipModel): its registers, state and
  inputs' synchronisers from their reset values, its next ones on its clock pin's rising edge, a synchronous or an
  asynchronous reset at its level, its Moore, Mealy and registered outputs, a don't care's bits and an unknown input's
  effect X; one with generics runs by its HDL. Tests: circuit-asm-chip (every ASM chart of the repository with no
  generics against its HDL run live, VHDL and Verilog; the lock's timer with an asynchronous reset active low; the
  server's runners).
