In short:

- **UVM test benches in the Simulation tab:** a test bench that uses UVM is listed as any other, with its menu
  (Simulate, Mutation Check…), and no longer shows as "(no units)" in the Design pane.

In detail:

- **A UVM test bench listed as any other (#9327):** the Design pane, the Simulation tab, Rename, Duplicate and the MCP's
  `project_info` and `set_top` read its modules, ports and instances without Accellera's library
  (`core/uvm-outline.js` `compileForList`): UVM's macros blanked, its classes' names declared empty. Opening a project,
  or `project_info`, no longer needs the library: it is downloaded by the first check or run that uses it.
- **Mutation Check of a UVM test bench (#9327):** run with the library in the interface too, as the MCP's `mutation`.
