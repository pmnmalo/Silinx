In short:

- **A source's language, the same four choices everywhere:** Source Properties, the Schematic editor's Language, New
  Source and every wizard offer Project Preferred Language, VHDL-93, VHDL-2008 and Verilog. A drawing or a VHDL file
  can be VHDL-2008 in a VHDL-93 project (or the other way round), its badge in the Design pane says so, and Vivado and
  ISE read it in that standard.

In detail:

- **One list of a source's languages (#6801):** `SOURCE_LANGUAGES` of `core/preferred-language.js` (Project Preferred
  Language, VHDL-93, VHDL-2008, Verilog), used by Source Properties, the Schematic sheet's Language, New Source's File
  Name and Location page, and the Module, Schematic, FSM, ASM, Petri Net, Circuit, Boolean Algebra, Test Bench,
  Clocking, Block Memory and XADC wizards, instead of a VHDL / Verilog list of each one's own. A drawing's choice is its
  own language (the project's `sourceLanguage`, VHDL-93 / VHDL-2008 / Verilog; an old `vhdl` read in the project's
  standard); a VHDL file written by hand takes its standard alone in Source Properties (Verilog shown disabled), kept in
  its entry (`vhdlStandard`). The HDL generated is the same text in both VHDL standards; its standard is the file's:
  its `[VHDL-93]` / `[VHDL-2008]` badge, Vivado's `read_vhdl -vhdl2008` per file, ISE's VHDL-200X when a source is
  VHDL-2008. The MCP's `set_source_properties`, `new_source`, `test_bench_wizard`, `clock_manager`, `block_memory` and
  `xadc_wizard` take the same values (`project`, `vhdl-93`, `vhdl-2008`, `verilog`; `vhdl` as before).
