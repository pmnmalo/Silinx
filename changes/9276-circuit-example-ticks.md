In short:

- **traffic-circuit and lock-circuit keep time:** on their breadboards each phase of the crossing now lasts its 4 seconds, and
  a wrong digit locks the lock out for 3 seconds; both raced through them in a fraction of a second. A project made before
  keeps its bench: make it again from the example.

In detail:

- **A Circuit example's `tick` is a pulse of one clock cycle a second (#9276):** the bench made for a module
  (`core/circuit-module-bench.js`) drove its `tick` (or `step`) with a 2 Hz square wave, high for about 12 cycles of the
  50 Hz `clk`, and the design counted each of them; the clock is now 1 Hz and goes through a 7474, its two flip-flops cleared
  while it is low, which gives one cycle of `clk` a period. A design with no clock input keeps the slow clock itself. A
  module whose displays do not fit the breadboard is refused with the columns it takes. Tests: the phases' and the
  lock-out's lengths in simulated time, by the drawings' engines, their VHDL and their Verilog.
