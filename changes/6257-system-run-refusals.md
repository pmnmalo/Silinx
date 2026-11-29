In detail:

- **A System's run time and nodes: one check (#6257):** Simulation Properties' and Emulation Properties' dialogs, the
  project's settings and the MCP's simulate refuse a run's time and an empty choice of nodes with the same check and
  the same message (core/system-alone.js `runTimeRefusal`, `runRefusal`): "its run's time: more than 0 and at most
  10000 ms (10 s)" (before, "from 0" although 0 was refused, the dialog's "from 1 to 10000 ms" and the MCP's "from 0 to
  1e10 ns") and "no node of … is chosen to run" (before, the dialogs' "Tick at least one node").
