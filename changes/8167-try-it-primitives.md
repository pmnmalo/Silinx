In short:

- Try it runs a design with a DCM, a block RAM or another primitive of the device on the compiled engine as the Board
  Emulator did: its LEDs showed nothing (#8167); a design with an XADC runs on the event-driven engine, its analog
  inputs' box shown, as the Board Emulator's (#8166).

In detail:

- The page's Try it elaborated an FPGA's module from Check Syntax's library, which has no primitives: its DCMs, block RAMs
  and buffers were left out of its netlist (a design on a DCM's clock never ran). `web/js/system-open.js` `prepareHere`
  elaborates it with the device's primitives (their libraries loaded first), its timing generics' elaboration too, as the
  Board Emulator and the MCP's `try_it` do; `test/ui/emu-prims.test.js` on Try it. Fixes #8167
- A design with an XADC: its netlist had none, compiled, and ran on the compiled engine with no XADC box. With its
  primitives, the compiled engine has no model of it and Try it runs it on the event-driven one, said in the console;
  `test/ui/emu-xadc.test.js` on Try it. Fixes #8166
