In short:

- **Run All ends at the last event that happens:** no longer at the time of a change that was cancelled, as the next edge of
  a clock stopped by its enable.

In detail:

- **SSim's Run All and Step leave out what will do nothing (#9492):** a transaction its driver deleted, a `wait … for`'s
  timeout after its event came, a thread's delay after `disable fork`. A clock stopped at 100 ns by its enable ends the run
  at 100 ns, not at 105 ns, its next edge's time. The waves, the VCD and the coverage are as before.
