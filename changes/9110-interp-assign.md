In detail:

- **The interpreter's assignments in a module of their own (#9110, #405):** `interp-assign.js` holds what was
  `interp.js`'s assignment targets (`resolveTarget`, `applyElem`, `applyWrite`) and assignments (`doAssign`, a Verilog
  intra-assignment delay's), moved as they were; `interp.js`, at 999 lines, goes to 831 and re-exports them. No change
  in behaviour: the examples' and the tests' test benches simulate as with main's module. Tests: interp-parts,
  hdl-boundary, silinx-hdl-package, code-size.
