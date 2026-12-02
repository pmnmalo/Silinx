In short:

- **The board's short name in the hierarchy:** the device row shows Basys2 (xc3s250e-4-cp132), no longer Digilent
  Basys2: every board without its maker.

In detail:

- **A board's short name (#6903):** the Design pane's device row, the Simulate, Emulate and Implement trees' and the MCP's
  project_info name the board without its maker (#6895's row: Digilent Basys2 → Basys2, Sipeed Tang Nano 9K → Tang Nano 9K,
  Terasic DE10-Lite → DE10-Lite), from its name and its vendor in one place (core/devices.js boardShortName: its
  vendor, a shared one's whole or a part, its first word, Numato Lab's Numato, or its initials, Good Stuff Department's GsD,
  dropped from the name's start; a name none starts kept, EDGE Spartan 6). Tests: board-name (new: every board against a
  table of the test's own, the edge cases), project-bench, mcp-project-nodes, UI tests of the row (projects, hierarchy,
  tasks, tasks-sim, view-trees, editing, design-uncompiled, bench-every-mode, task-hierarchy, tasks-emu-procs, emu-xc7).
