In short:

- **The evaluation board in the hierarchy:** an FPGA project with a board shows the board under its row, its device beside
  it (Digilent Basys2 (xc3s250e-4-cp132)); one with no board, its device (xc3s250e-4-cp132), as before.

In detail:

- **The device row names the board (#6895):** the Design pane's device row is the evaluation board's name, the device its
  meta, when the project has a board (web/js/design-system.js topRow); Simulate's, Emulate's and Implement's trees the
  same, "Digilent Basys2 (xc3s250e-4-cp132)" (web/js/task-hierarchy.js hierarchyDefs); the MCP's project_info tree too
  (server/mcp-projects.js systemOf). With no board, the device as before. Tests: project-bench, mcp-project-nodes, UI
  bench-every-mode (a board, none, another), view-trees, hierarchy, tasks, tasks-sim, editing, design-uncompiled.
