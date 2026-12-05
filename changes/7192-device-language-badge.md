In short:

- **A device's language in the Design pane and its Properties:** its row's badge says it (VHDL-93, VHDL-2008, Verilog, C,
  MicroPython…) and opens the bench; an FPGA board's Properties have one HDL language field (VHDL-93, VHDL-2008, Verilog).

In detail:

- **A device's language shown and set on its part (#7192, part of #7189):** the Design pane's device row (a single device
  project's) and each node's row (a multi-device project's) carry its language as a badge, which opens the bench where its
  Properties change it; an FPGA board's or chip's Properties have one HDL language field, VHDL-93, VHDL-2008 or Verilog,
  setting its part's lang and VHDL standard together (core/bench-node.js setNodeProps, as edit_circuit's set). Portuguese.
  Tests: UI device-language-props.
