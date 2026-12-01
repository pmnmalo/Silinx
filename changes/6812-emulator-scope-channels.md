In short:

- The Board Emulator's oscilloscope: a Watch row's CH1 / CH2 puts its signal on the scope, the channel lists offer each
  bit of a vector too (`led(0)`) and say what to do ("CH1: pick a signal…"), and the scope names each channel's signal
  at the top of its case (CH1 tick).
- The Watch and the channel lists name each signal from the top (`u_u1.q`, not `breadboard.u_u1.q` cut to
  "breadboard…"), the whole path in its tip; a long name wraps.
- The Watch and the oscilloscope's channels and settings are kept in the project and come back when the emulator is
  opened again.

In detail:

- **The Board Emulator's Watch and oscilloscope (#6812):** core/emulator-view.js names each signal from the top
  (its path without the top's name), lists the Watch's signals and the scope's channels (each one-bit signal and each
  bit of a logic vector up to 64 bits, its bit in the value by its range's direction, VHDL's `led(0)`, Verilog's
  `led[0]`; core/scope.js waveTrace takes the bit), and keeps a module's view in the project's description (`emulator:
  { <module>: { watch, scope: { ch1, ch2, tdiv, vdiv, source, level, edge, mode } } }`): checked, changed in part,
  resolved against the design. web/js/emulator-side.js: the Watch's rows by name, the whole path their tip, wrapped (its
  value's column too), a one-bit signal's row with CH1 and CH2; restored when the emulator opens (a name no longer in
  the design said in the console, in Portuguese too), its first update once the emulator is mounted.
  web/js/emulator-scope.js: the channel lists by name ("CH1: pick a signal…", each list's tip saying how a signal gets
  there), a Watch row's channel through `setChannel`, its channels and settings saved at each change and restored;
  web/js/circuit-draw-scope.js names each channel's signal at its probe (`probes`, the Board Emulator's: CH1 tick, CH2 —).
  MCP: set_process_properties' `emulator` (server/mcp-emulator-view.js) sets a module's Watch and scope, the same
  checks. Docs: the user guide's "Watching a signal on the oscilloscope", PROJECT.md's `emulator`. Tests:
  emulator-view (new), mcp-emulator-view (new), UI emu-watch-scope (new: the names, a Watch row's CH1, a vector's bit
  on CH2, both measured, saved, restored, a missing name said, Portuguese; the compiled engine's Watch restored),
  emu-scope, mcp-settings, mcp-s6-map.
