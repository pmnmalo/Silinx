In detail:

- **An FPGA board part's pins are its constraints file's (#6700, part of #6590):** the MCP's `edit_circuit` `set` took
  a board part's `pins` and kept them on the part, where nothing reads them as its constraints, while the Properties
  offer no pins field (its pins in its constraints file since #5581). It is now refused, said with the file to write
  them in: "F1 (fpga): its pins are in its constraints file, fpga/uart.ucf: write them there (write_file, Edit
  Constraints), not on its part" (core/bench-node.js `setNodeProps`). Tests: bench-node, mcp-bench-only.
