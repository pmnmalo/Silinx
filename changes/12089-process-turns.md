In detail:

- **A process that repeats and reaches its `wait` some turns later is simulated (#12089)**: a VHDL process whose `wait` is in an `if`, or a
  Verilog `always` whose delay is, was stopped after its first turn as one that loops forever. One with nothing that waits is still
  stopped at once, and one that does not reach it in 100 000 turns. Test: process-turns.
