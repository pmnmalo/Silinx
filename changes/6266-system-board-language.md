In short:

- Change Mode from System to Board or Circuit keeps the kept node's language: a Verilog node gives a Verilog project.

In detail:

- **Change Mode keeps the node's language (#6266):** going down from a System, the kept FPGA or design node's language
  becomes the project's Preferred Language (its VHDL standard kept), said in the Console and in the MCP's
  set_design_properties mode; before, a Verilog node became a VHDL project and its next module a .vhd
  (core/mode-change.js).
