In detail:

- **The MCP's set_design_properties on a System's or a processor board's project (#6267):** a board, a device, a synthesis
  tool or a Preferred Language given for one fell through to an FPGA project's path and was saved (an Arduino Uno's
  project became a Basys2's); Design Properties shows none of them for such a project. They are refused now, saying
  where the node's board and language are (its System document, `edit_system`) and that `mode` or `profile` is what it
  takes. `test/mcp-settings.test.js`: the refusals, nothing changed.
