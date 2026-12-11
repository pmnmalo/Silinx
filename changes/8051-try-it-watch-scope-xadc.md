In short:

- In the System Emulator, each FPGA board's box has its Watch, its oscilloscope and its XADC's analog inputs, as the
  Board Emulator's side panel has them.

In detail:

- **An FPGA's design looked into in the System Emulator (#8051, phase 3d):** the Watch shows the values of a design's signals after
  each run, on either engine. The oscilloscope draws the event-driven engine's waveforms, which the worker records from a
  channel's choice and sends what changed with each state. The XADC's inputs are set in the worker, on the event-driven
  engine. All three come from `core/system-emu-watch.js` and `core/system-host.js` (`watch`, `scope`, `xadc`), and the
  project keeps the Watch and the scope. The MCP's `try_it` takes `watch` (the signals' values at the end) and an `xadc`
  control.
