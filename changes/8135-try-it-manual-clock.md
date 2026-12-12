In short:

- Try it runs a design clocked from a button: one clock edge per press, as the Board Emulator did; it stopped at
  "compiling…" before (#8135).

In detail:

- An FPGA node's input named clk on a button's or a switch's pin (not a clock pin of its board) is a manual clock: Try
  it no longer drives it at the board's clock (it stopped at "compiling…"), the design runs on its board's clock's steps,
  each press of the button is one edge, and the board says "Manual clock clk (BTN): one edge per press"
  (`core/system-build.js` `fpgaClock`, `web/js/system-emu-view.js`; the Board Emulator's #347). Part of #8135
