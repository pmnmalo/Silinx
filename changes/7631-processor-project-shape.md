In short:

- **A processor board's project in Open Project shows its board,** no longer "Multi-device"; the MCP's list_projects and
  project_info no longer give a processor board's or a multi-device project an FPGA part.

In detail:

- **A project's shape said by one rule (#7631):** a processor board's single device project (a Pico, an Arduino…) has the
  embedded profile, which counts as a System's; where its shape was said by that alone, Open Project's row of a Pico W
  project said "Multi-device", list_projects gave it the default FPGA part (`pico-w (xc3s250ecp132-4)`), and a
  multi-device project `no board (xc3s250ecp132-4)` in list_projects and project_info. Now core/processor-board.js
  `isMultiDevice` (a System profile's project that is no processor board's) says it: a processor board's project its
  board, no FPGA device; a multi-device project said so, no board nor device. Tests: processor-board (isMultiDevice),
  mcp-project-shapes (new: list_projects' and project_info's lines and data), UI processor-board (Open Project's row).
