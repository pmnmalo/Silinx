In detail:

- **A System's FPGA node's constraints file checked as typed against its node (#6476):** the editor's live check, its
  completion and its toolbar's Check Syntax checked a node's constraints file (the uart-zynq example's
  `zybo/leds.xdc`) against the System project's own top, board and device (none), so a constraint on a port that is
  not the node's top's was not marked; they take the node's target now (`nodeConstraintsTarget` of
  `core/system-constraints.js`, which the MCP's `check_constraints` uses too, and `constraintsTargetOf` of
  `web/js/implement.js`, loaded with the file). `test/ui/node-constraints-live.test.js` (failing on main). (`server/mcp-constraints.js` no longer tests
  a node's kind by its name: `test/kind-conditions.test.js`'s list one shorter.)
