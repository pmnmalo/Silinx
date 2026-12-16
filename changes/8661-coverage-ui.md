In short:

- **Coverage Report:** after Simulate Behavioral Model, the Simulation tab's Coverage Report says how much of the design the
  test bench exercised, per instance: statements, branches, ports' toggles, the state machines' states and transitions,
  and the cover points you declare with `-- @cover <name>`. The lines never run are marked in their editors, the states
  never reached on their state diagrams and ASM charts.

In detail:

- **The Coverage report in the interface (#8661):** web/js/coverage-ui.js (each behavioural simulation's coverage counted,
  its report made again after each run of its SSim, its summary and warnings in the console, the marks in the open
  editors) and web/js/coverage-view.js (the document `coverage:<module>`: the instances, the totals, what one left
  uncovered, its status line); the Simulation tab's process Coverage Report; the HDL editor's `markUncovered`, the state
  diagram's and the ASM chart's `setCoverage`; Portuguese (web/js/i18n-coverage.js); the MCP parity map. traffic-fpga's
  test bench has three cover points (`walk_request`, `night_on`, `all_checks_passed`).
