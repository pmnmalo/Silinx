In short:

- **Verilog's `always @(e)` on a named event** no longer runs once at the start of a simulation, before any trigger.

In detail:

- **An `always` on a named event waits for its trigger (#9609):** `always @(e)` ran once at time 0 though nothing had
  triggered `e`; a sensitivity list with a named event, alone or with signals (`always @(e or s)`), now waits first, as
  one with an edge. A list of signals alone runs at the start as before. Synthesis and the compiled simulator, which read
  such a block as combinational logic, refuse it by the event's name.
