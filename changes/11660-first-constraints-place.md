In detail:

- **The first constraints file made for an FPGA of a bench of several devices is its top's in the device's `constraints/` (#11660),** as #8302 has it and a
  device alone does: `fpga/constraints/top.ucf`, by I/O Pin Planning, Back-annotate Pin Locations, Implement in and the MCP's `pin_planning`. It was made in the
  device's folder, `fpga/top.ucf`. A file already there stays there and is still the one used; no second one is made.
