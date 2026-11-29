In short:

- A System project's FPGA node's constraints file is on Implement's and Emulate's Files page, as a one-FPGA project's,
  no longer a row of the Design pane.

In detail:

- **A System node's constraints on the Files page (#6316):** core/flow-files.js's flow files of a System project are
  its FPGA nodes' constraints files, each in its node's folder (`node` its folder), so Implement's and Emulate's Files
  page lists them and the MCP's `project_info` says them (`flowFiles`); the Design pane's node branch no longer shows
  them (web/js/design-system.js): each task keeps its own tree. Tests: flow-files, mcp-flow-files, the UI tests
  design-file-rows (not in the Design pane, on the Files page, opened) and design-system-groups.
