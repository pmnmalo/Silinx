In short:

- **Drawings in SystemVerilog:** every drawing (schematic, ASM chart, state diagram, Boolean algebra, Petri net,
  circuit, register map) generates SystemVerilog, a `.sv` file, in a SystemVerilog project or when SystemVerilog is its
  own language.

In detail:

- **Drawings generate SystemVerilog (#8034, its fourth phase, the maintainer's D3):** a drawing's model keeps
  `verilogStandard: 'sv'`, as a VHDL-2008 one keeps its standard; its HDL is its generator's Verilog rewritten in
  SystemVerilog's idiom by `core/sv-writer.js` (`logic` for `reg` and for a `wire` with one driver, `always_ff` for a
  clocked process, `always_comb` for a combinational one with no latch, every other process an `always`), in a `.sv`
  file from its creation. SystemVerilog is one of a drawing's language choices everywhere (Source Properties, its
  Properties, New Source, the wizards, the MCP's `new_source` and `set_source_properties`; the refusal of phase 2
  removed); a conversion's drawing in a SystemVerilog project is SystemVerilog's, a SystemVerilog module converts back to
  one, and Eject keeps its `.sv`. Tests: test/sv-writer.test.js (the writer's rules; every example's drawing, of every
  kind, in SystemVerilog compiled with its Verilog's warnings, simulated with the same outputs and proved equivalent to
  its Verilog by core/verify.js), test/mcp-drawings-sv.test.js (traffic in SystemVerilog: its drawings' `.sv`, Check
  Syntax with no warning, simulation, Eject, convert_drawing, convert_module, a drawing's own Verilog and back),
  test/mcp-new-source.test.js, test/view-hdl.test.js, test/preferred-language.test.js, test/eject.test.js, the UI tests
  systemverilog-language and source-language-choices; the specification (docs/PROJECT.md, docs/UI-GUIDELINES.md).
