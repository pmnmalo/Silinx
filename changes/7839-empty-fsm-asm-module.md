In short:

- Every new source is its module from the start, an empty one included: a new, empty state diagram or ASM chart now
  makes its HDL file (VHDL or Verilog) or, in a microcontroller's folder, its C or MicroPython at once, and its row in the
  Design pane shows its language, as the other drawings' already did.

In detail:

- **An empty state diagram or ASM chart makes its module's file (#7839):** a drawing with no states yet, as New Source and
  the MCP's `new_source` make it, had no target file and no language badge, since "no states" was an error that stopped
  its generation. It is now a warning (Check: "The diagram has no states…", "The chart has no states"), and the drawing
  makes its module's skeleton: the entity or module of its ports (its clock and reset first, core/hdl-emit-fsm.js
  `emptyMachine`), its outputs at their default values, no state register, in VHDL-93, VHDL-2008 and Verilog; in a
  processor's node its C (an Arduino's, a PIC24's) or MicroPython (an ESP32's, a Pico's), its outputs' defaults each
  tick. Check Syntax of it says no warnings. An ASM chart with boxes but no state keeps its errors; an empty diagram's
  encoded table and gate-level schematic say it has no states, its ASM chart (related_view) is an empty chart, and as a
  chip of a circuit its HDL runs it, as before.
- **Every empty source, in every target language (#7839):** the rule written in the specification (CLAUDE.md's Design pane rule, docs/PROJECT.md,
  docs/ARCHITECTURE.md) and checked for every kind New Source makes: the schematic, the truth table, the Petri net, the
  circuit, the register map and the C / C++ functions of Silinx HLS on an FPGA (they made their files already), the
  state diagram, the ASM chart, the Petri net and the truth table on an Arduino, a PIC24, an ESP32 and a Pico. A drawing's
  C on the STM32 and MSP430 boards, empty or not, is #7842.
