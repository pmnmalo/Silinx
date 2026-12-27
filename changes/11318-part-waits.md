In short:

- **Simulation**: a process that waits for a record's field, an array's element or a slice no longer runs when another part of the signal changes.

In detail:

- **A process that waits for a part of a signal (#11318):** `process (s.c)`, `wait on m(1)`, `wait until s.c = '1'`, `wait until f(s.c) = '1'`, a concurrent assertion and a concurrent procedure call, `lg(s.c);`, and Verilog's `@(v[3:2])`, `@(mem[1])` and `@(s.a)` ran for every change of the signal, so that what they count was wrong, with no message. They run for that part's changes, as in GHDL and Icarus Verilog. A design that relied on the extra run now behaves as in GHDL and Icarus Verilog; the usual cause is a sensitivity list that misses a signal, or a part of one, that the process reads.
