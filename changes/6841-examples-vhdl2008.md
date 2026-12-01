In short:
- The VHDL examples are VHDL-2008: their drawings' combinational processes are `process(all)`.

In detail:
- The examples whose Preferred Language is VHDL (all but clock-fpga and pong-fpga, in Verilog) are VHDL-2008 projects: their `silinx.json`'s `vhdlStandard`, their drawings' models with it, their drawings' HDL made again, `process(all)`; ISE's projects of them say VHDL-200X, Vivado reads their VHDL with `-vhdl2008` (#6841).
- A drawing read from its HDL (an ASM chart's, a state diagram's) keeps VHDL-2008 when its HDL has a `process (all)`, so a VHDL-2008 drawing's HDL reads back as it was generated, not as changed by hand (#6841).
- A drawing made by a conversion (Convert to Schematic, to ASM chart, to State Diagram, Create Boolean Algebra; the MCP's `convert_module`, `convert_drawing`) is in the project's VHDL-2008 when that is its language (#6841).
