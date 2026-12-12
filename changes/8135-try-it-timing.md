In short:

- Try it's side panel lets you choose how much an FPGA's timing generics are divided (real, ÷10 … ÷100000), as the
  Board Emulator's Timing list did (#8135).

In detail:

- Each FPGA's box in Try it's side panel has a Timing list, the Board Emulator's: its timing generics divided by the
  value chosen, the bench run again with it and the console saying it (`web/js/system-emu-side.js`,
  `web/js/system-emu-view.js`, `web/js/system-emu-open.js`); with none chosen, the engine's default as before. The MCP's
  try_it takes it as `timing` ({ id: k }), an id that is no FPGA of the run refused (`server/mcp-try-it.js`,
  `server/mcp-system-sim.js`). Part of #8135
