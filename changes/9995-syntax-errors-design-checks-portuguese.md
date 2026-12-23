In short:

- **Portuguese:** the syntax errors of VHDL and Verilog and the design checks (latch inferred, incomplete sensitivity
  list…) are in Portuguese too, with the English original in each message's help.

In detail:

- **The syntax errors and the design checks in Portuguese (#9995):** as the elaboration's and the simulator's errors
  (#9788), the VHDL and Verilog parsers' errors and warnings and the design checks' messages are drawn in the interface's
  language in the console, the Errors / Warnings tabs and the editor's tooltips, each one's help giving the English original
  (*Em inglês*). A line that says such an error (the Test Bench Wizard's, an exercise's ports, the I/O Pin Planning's, a bench's
  run) has it in Portuguese too. The messages themselves stay English for the MCP server, a shared project's followers, the
  exercises' results and the quick fixes; the tools' lines (XST, Yosys, Vivado…) stay as written. The translations load only
  when the interface is in Portuguese.
