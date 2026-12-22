In short:

- **Run All ends at the last event:** a simulation with nothing left to run stops at its last event's time, the same in
  every run and on every computer.

In detail:

- **SSim's Run All ends at the last event's time (#9338):** its line, the cursor and the waves' end were the end of the
  chunk the run was in, whose length follows the computer's speed. A debugger's step that runs out of events ends there
  too; Run for still goes on for the time it is given.
