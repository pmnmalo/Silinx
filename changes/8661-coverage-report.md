In short:

- **Coverage of a simulation (MCP):** `simulate` with `coverage: "summary"` or `"full"` says how much of the design its
  test bench exercised: the statements, branches, ports' toggles, state machines' states and transitions, and the test
  bench's cover points (`-- @cover <name>`).

In detail:

- **A simulation run's coverage report (#8661):** core/coverage.js (`startCoverage`, `coverageReport`, `coverageData`,
  `coverPoints`) and core/coverage-fsm.js (`fsmsOf`, `fsmCoverage`, `drawingCoverage`): the state machines found in the
  elaborated HDL (a case on named constants that assigns its own signal, or its next state's), their states and
  transitions (a self-loop not counted), a drawing's by name; the cover points `-- @cover <name>` / `// @cover <name>`;
  the instances in the hierarchy's order, the test bench out of the totals; the summary line and the warnings. The MCP's
  `simulate` takes `coverage` (`off` by default, `summary`, `full`), its lines and messages after the run's, its
  `data.coverage`. Written in docs/SPECIFICATION.md and docs/PROJECT.md (coverage is not stored).
