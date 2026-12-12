In short:

- Try it on a bench FPGA's netlist model with a cell Silinx has no model for asks "Run anyway?", as the Board Emulator
  did (#8135).

In detail:

- Try it on a bench FPGA's netlist model (post-synthesis, post-translate, post-map, post-route) whose cell or entity
  has no model says its errors in the console and asks "Run anyway?" (No: nothing runs), as the Board Emulator and
  Simulate ask (`web/js/system-emu-open.js`); the MCP's try_it runs it and says it in a WARNING line
  (`server/mcp-system-sim.js`). The check and its words are `core/model-errors.js`, which the Board Emulator's and
  Simulate's question now use too; the question is translated into Portuguese. Part of #8135
