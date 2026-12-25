In short:

- `Idle`: a loop that waits passed without running each of its turns.

In detail:

- **`Idle` (#10589):** `new Idle(cpu, devices).run(cycles)` runs the core as `cpu.run(cycles)` does, with the same registers, memory,
  clocks and count of instructions at its end, and passes the turns of a loop that leaves everything as it was. `devices` says until
  when a peripheral's register holds its value. `Psr` and `Cp15` count their changes for it.
