In short:

- **Simulate the bench:** a bench that holds a circuit is a design module of the simulation: the Simulation tab's
  "Select design module to simulate…" lists it by the project's name, and it can be simulated and given a test bench by
  the Test Bench Wizard, as any module.

In detail:

- **The bench, a design module of the simulation (#9135):** a bench that holds a circuit (an input, an output or an
  IC: a Circuit project's, a single device's beside its board) is listed after the top in the Simulation tab's list, by
  the name the Design pane gives it (the project's); chosen, it is the module Simulate runs and the one the project
  row's [Add] makes a test bench for; its HDL is made in memory, as its drawings' (#8219), no file, no row of its own.
  A bench with no circuit, a bench of several devices' boards and cables alone, is left out of the list.
  The MCP's `project_info` lists the modules Simulate can run (`simulationModules`, the bench among them), and
  `set_top`, `simulate`, `test_bench_wizard` and `new_source` `test_bench` take the bench (the wizard's module by default
  the one chosen to simulate).
