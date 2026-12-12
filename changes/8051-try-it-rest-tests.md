In short:

- Try it runs a design with a combinational loop on the event-driven engine and says why, as the Board Emulator did.
- A closed Try it no longer stays in memory, and its Watch's and XADC's messages name the FPGA once.
- A document you open while Try it runs again after a save stays in front.

In detail:

- **Try it's fallback for a netlist the compiled engine refuses (#8172):** `core/system-run.js` `systemInputs`, with
  `fallback` (the page's Try it and the MCP's `try_it`), compiles an FPGA's netlist once, as a check only
  (`compileNetlist`, no activity profile), before the run. A netlist made but refused (a combinational loop) runs on
  the event-driven engine, and the console says why, where the worker said `ERROR: … combinational loop through 'a':
  not compiled` and nothing ran. Without `fallback` the netlist is taken as before. Test: test/system-engines.test.js.
- **A closed Try it's view freed (#8173):** the side panel's oscilloscope kept a language listener that held the whole
  closed view (about 3500 nodes per run). `web/js/system-emu-look.js` `lookInto` returns a stop, which the view
  (`web/js/system-emu-view.js`) calls on Power cycle and on close. Test: test/ui/memory.test.js.
- **The Watch's and the XADC's messages (#8170):** the node was named twice (`WARNING: Try it: basys3: basys3: the
  Watch's signals …`); now once. Test: test/ui/emu-watch-scope.test.js.
- **The document in front after a run again (#8175):** Try it's run again after a save put back the document that was in
  front when it began, even over one the person had opened since (the constraints file after the source's save).
  `web/js/system-emu-open.js` undoes only Try it's own coming forward. Test: test/ui/emu-refresh.test.js.
- **The Board Emulator's remaining UI tests on Try it (#8051 phase 6b):** emu-hidden, emu-menu, emu-note, emu-refresh,
  emu-scope, emu-watch-scope, emu-paused-press, emu-buttons-event, emulator-modules, emulator-panels, emulator-parts,
  emulator-serial, emu-board-size, tasks, memory, sim-emu, open-toolchain, standalone, the phone's and the tablet's and
  the usability tests run on Try it. The tests that Try it's own tests cover are removed (collab-emu, emu-board-fit,
  emu-engine, phone-emu, print-emulator), as are the single device's netlist-model tests (open-toolchain's #490, #561,
  #695 #698; standalone's #625): Try it runs a single device's RTL, and the model choice is #8118's.
