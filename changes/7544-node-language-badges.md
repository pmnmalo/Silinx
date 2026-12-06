In short:

- A multi-device project's FPGA shows its VHDL standard in the Design pane ([VHDL-2008] when it is), and a Pico running
  CircuitPython shows [CircuitPython]; the multi-device examples' FPGAs are VHDL-2008, as their modules.

In detail:

- **A device's language badge in a multi-device project (#7544):** the Design pane's nodes (core/project-nodes.js, which
  project_info gives too) left out a node's `vhdlStandard` and `runtime`, so an FPGA's badge was always [VHDL-93] and a
  CircuitPython board's [MicroPython]; they are kept now. The multi-device examples' FPGA parts (adc-pmod, i2c-avr,
  regs-avr, regs-zynq, spi-avr, uart-avr, uart-fpga-esp32, uart-fpga-microbit, uart-fpga-pic24, uart-fpga-pico,
  uart-two-fpga, uart-zynq) had no VHDL standard though the examples are VHDL-2008 (#6841): theirs is `2008` now, so a
  device's badge and its modules' agree. Tests: project-nodes, mcp-project-nodes (project_info's nodes), examples-device-standard (new: every example's FPGA device
  of the project's standard), the UI test system-new-project (uart-fpga-pico's [VHDL-2008] and [CircuitPython]).
