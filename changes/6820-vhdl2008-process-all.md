In short:

- **VHDL-2008 drawings write VHDL-2008:** a state diagram, an ASM chart, a Petri net or a register map in VHDL-2008 (its
  own language, or the project's) generates its combinational processes as `process (all)`; switching the project
  between VHDL-93 and VHDL-2008 makes the drawings' HDL again.

In detail:

- **process(all) in a VHDL-2008 drawing's HDL (#6820):** the drawing's model keeps its standard beside its language
  (`vhdlStandard: '2008'`, kept by every kind's normalizer; `core/preferred-language.js` `modelStandard`,
  `sensitivity`), so the editors, the builds, Check Syntax and the MCP make the same HDL. The state diagram's and the
  ASM chart's next-state and output logic, the Petri net's outputs and the register map's read multiplexer are
  `process (all)` in VHDL-2008, their clocked processes as before; VHDL-93 and Verilog unchanged. `drawingInLanguage`
  takes a language id (vhdl-93, vhdl-2008, verilog); Source Properties, the Schematic sheet's Language, Design
  Properties and `set_design_properties` (VHDL-93 ↔ VHDL-2008 now makes the drawings' HDL again), and a new drawing in
  a VHDL-2008 project set it. A circuit's ICs keep their chips' models as they are.
