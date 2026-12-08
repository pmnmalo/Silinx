In short:

- **HDL in a project with no device:** a project with no board (a circuit) now takes and shows HDL like any other:
  VHDL and Verilog modules and test benches through Add Source, Import Source and the wizards (each with its Language),
  its drawings' HDL badges and files, Check Syntax under its own name, the HDL notations of a truth table and the
  editors' HDL settings. Only a device's own things stay out there: the flow, the constraints and the device primitives.

In detail:

- **The HDL rule of a project with no device retired (part of #7892, after #3780 and #3891):** its sources are the
  bench's (`core/source-types.js`: modules, test benches and packages, HDL imports, the HDL view); no HDL file is refused
  or hidden there any more (`core/source-guard.js`, `web/js/design-only.js`, the MCP server's `checkDesignOnly`, which now
  refuses only the flow and the ISE export). Its messages name the HDL files as any project's: Check Syntax (not Check
  Design), "Generate HDL File…" (not "Make Module…"), the drawings' HDL changed outside Silinx, Remove and Rename, the
  Test Bench Wizard and Verify. The editors show their HDL settings in it (a schematic's Language and HDL type, a state
  diagram's coding style, an ASM chart's generics, a truth table's HDL notations, a symbol's equivalent HDL, the HDL
  BLOCK). The MCP tools do the same (new_source, import_source, write_file, read_file, related_view, symbol_info,
  check_syntax, project_info, new_project start circuit with a language).
