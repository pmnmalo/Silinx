In short:

- **The MCP checks a System with `check_drawing` on its bench:** it says what Check Bench says. `check_system` still
  answers for one release, deprecated.

In detail:

- **`check_drawing` on a System project's bench (#6695, step 5 of #6590):** a System project's bench (a processor
  board's Board project's too) or a System document of before (migrated onto its bench) is checked as Check Bench checks it
  (server/mcp-system.js `checkBench`): the System described, its wires, its checks, its build plan (`plan`) and, with
  `boards`, its nodes' connected boards. The drawings' HDL files are checked first, as before a flow. `check_system`
  is its deprecated alias for one release: the same result, its last line
  `WARNING: check_system is deprecated (#6590): check_drawing on the bench.` The MCP tests check the bench with
  `check_drawing`; docs/SYSTEMS.md and the MCP guide name it.
