In short:

- Import Source on an FPGA takes a C or C++ function of Silinx HLS and SystemVerilog (.sv) with its Verilog headers (.vh).

In detail:

- **An FPGA's Import Source takes the HLS sources and SystemVerilog (#6097):** `.c`, `.cpp`, `.h` and `.hpp` (the C and
  C++ functions New Source makes) and `.sv`, `.vh` (Verilog to Silinx, `core/file-kinds.js`: Check Syntax compiles them),
  into src/ or the node's folder.
