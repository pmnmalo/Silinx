In short:

- **SystemVerilog, a Preferred Language:** a project, a device or a source can be in SystemVerilog: its files `.sv`,
  its badge `[SystemVerilog]`; Check Syntax warns of SystemVerilog written in a `.v` file.

In detail:

- **SystemVerilog as a language (#8034, its second phase):** the fourth Preferred Language (New Project, Design
  Properties, Settings ▸ Device Languages, a device's Properties) and the fifth choice of a source's (New Source, the
  wizards, Source Properties), stored as Verilog with `verilogStandard: 'sv'` (silinx.json, a device's part or node).
  New Source's modules and test benches and every wizard's module are `.sv` files in it, badged `[SystemVerilog]`, as is
  a SystemVerilog FPGA's row; a drawing's HDL stays VHDL or Verilog (SystemVerilog refused as a drawing's own language,
  its HDL in Verilog in a SystemVerilog project, until phase 4). Check Syntax (the interface's, the editor's and the
  MCP's `check_syntax`) warns at the first of each SystemVerilog construct in a `.v` file: *SystemVerilog construct
  'logic' in a Verilog file: rename it .sv*, its hint how. The MCP's tools take `systemverilog` (`new_project`,
  `set_design_properties`, `new_source`, the wizards, `test_bench_wizard`, `set_device_languages`, `change_device`,
  `edit_circuit`'s `verilogStandard`). Tests: test/preferred-language.test.js, test/device-languages.test.js,
  test/system-edit.test.js, test/mcp-new-source.test.js, test/mcp-wizards.test.js (the files, Check Syntax's exact
  warnings, the simulation with none), test/ui/systemverilog-language.test.js and test/ui/source-language-choices.test.js
  (English and Portuguese); the specification (docs/PROJECT.md, docs/UI-GUIDELINES.md).
