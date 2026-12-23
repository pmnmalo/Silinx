In detail:

- **Verilog translated to VHDL, an instance's escaped names (#9728):** a port, a parameter or a module whose name VHDL cannot write
  (`.\B[0] (b[0])`) is refused with its line, the message naming it and the module to rename it in; it was written as it is, which
  does not compile.
