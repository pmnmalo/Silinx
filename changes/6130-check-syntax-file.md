In detail:

- **check_syntax of one C or C++ source (#6130):** the MCP server's check_syntax takes `file` and checks it as its
  editor's Check Syntax: an FPGA's C by Silinx HLS (its top function, its RTL blackboxes), a processor's C, C++ or
  sketch by its own checks (#6127), with the Console's lines and messages.
