In short:

- UVM test benches: Simulate and Check Syntax add Accellera's UVM library to a design that uses it, and SSim's console
  shows its test's messages and report.

In detail:

- **Accellera's UVM library, part 3e (#8665):** Check Syntax, Simulate and the MCP's `check_syntax` and `simulate` add
  the library's sources before a design's when one of them includes `uvm_macros.svh` or imports `uvm_pkg`
  (`core/uvm-lib.js` `withUvm`); the page reads its tarball once from the local server or the browser edition's assets
  (`web/js/uvm-load.js`), a console line saying so; its files are left out of the simulation's coverage. Tests: uvm-lib,
  mcp-uvm, ui/systemverilog-uvm.
