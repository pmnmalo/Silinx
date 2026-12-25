In short:

- **An FPGA's top module is one of its own:** with one FPGA on the bench too, Set as Top Module on a module of the bench
  offers to move it into the FPGA first.

In detail:

- **A lone FPGA's top is a module of its folder, or of the Library (#10770):** a module only the bench has was accepted,
  though refused with several devices. Set as Top Module and the MCP's `set_top` refuse it, naming the move into the FPGA; the
  Design pane offers that move, then makes it the top. A project saved with such a top opens as it was, still built; the
  console offers the move once, *Move to basys2* or *Not Now* (remembered in the browser, not in the project), and
  `project_info` says it; for a circuit, which no FPGA
  takes, both name its Convert to Schematic instead; with a second device placed beside it, its build says why
  it stops, before only that the project had no design files. The move is offered with several devices too. The MCP's
  `new_project` and `write_file` name the device's folder as the place of its sources.
