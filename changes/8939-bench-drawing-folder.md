In short:
- A drawing added to the bench of a new FPGA project no longer gets an HDL file: the FPGA gets its folder, with its empty constraints file.

In detail:
- A drawing made on the bench (Add Source, the MCP's `new_source` with `node: bench`) while the project's lone FPGA's folder is still empty first makes that folder, with the FPGA's empty constraints file (`xc3s250e/constraints/top.ucf`, its family's format), nothing moved, the console saying it: the root's `src/` is then the bench's, and the drawing has no HDL file, neither when it is made nor when the project opens again; a file written by its path alone stays the FPGA's (#8769) (#8939).
