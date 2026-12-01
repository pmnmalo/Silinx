In short:

- **A debugger:** `simDebugger(sim)`'s breakpoints on statements' lines, its steps (into, over, out, Run to Cursor,
  Pause) and where the run stopped (`sim.stopped`: its process, time, delta, variables and calls).

In detail:

- **The simulator's debugger (#6650):** `simDebugger(sim).setBreakpoints([{ file, line }])` (each on its line's first
  statement, or the next line's; the others warned), `resume({ mode })` and `pause()` (src/sim-debug.js); the
  interpreter asks it before each statement of a process (a function's are not stops), the simulator ends its run at a
  stop in the middle of its delta and goes on from that statement (`sim.run`'s `stopped`, its `pending` true). The
  variables of a process, a task and a procedure keep their names for it (FrameBuilder's `names`, a process's and a
  subprogram's `varNames`, `varTypes`), a subprogram its file.
