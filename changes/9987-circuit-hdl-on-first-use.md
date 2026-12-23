In detail:

- **The circuits' HDL generator loaded on first use (#9987):** the page loaded it at every start, in projects without a
  circuit too. It now loads before the first circuit whose HDL is made, with the VHDL to Verilog translator (#10009):
  `core/circuit-hdl-lazy.js`, awaited by every path that makes one (the interface, the MCP server, the grader, the browser
  edition); a bench of a board alone does not load it. The HDL made is the same. The start-up goes from 646 to 632 modules
  and from 3,629 to 3,532 KiB. Its budget is lowered from 646 to 636 modules, four above what loads, as with no room any
  change that adds one module to the start-up fails, and two that pass alone go over it together; its 3,636 KiB stay for
  now, for the boards already on their way. When the load fails, a warning says why and the next need of it tries again
  (`test/circuit-hdl-lazy.test.js`).
- **The top module kept when a circuit's HDL could not be loaded (#9987):** a project opened while the translator of its
  Verilog circuit could not be loaded (#10009) took the circuit's module for one no longer in the project: its top module,
  or its simulation's, was replaced and saved. It stays as it is. Regression test: `test/ui/circuit-hdl-lazy.test.js`.
- **An old project's circuit kept with its HDL file in the same case (#9987):** a circuit whose base was its HDL file (a
  project of before #220) was unlinked from it and left out of the project, its HDL not made taken for a different one. It
  is left as it is until the next opening. Regression test: `test/ui/circuit-hdl-lazy.test.js`.
