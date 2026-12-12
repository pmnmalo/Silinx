In short:

- Try it's board prints as the Board Emulator's did: the board as shown, its Watch and its time (#8135); a click on a
  switch the design does not use no longer stops it with an error (#8144).

In detail:

- Try it's document has a print view of its own (`web/js/emulator-print.js` `sysEmuPrintView`): its boards as shown, its
  side panel (each FPGA's model, engine and Watch, the terminals' text) and the emulation's time, without its toolbar,
  selects and buttons, on one page (the Board Emulator's #1512). Part of #8135
- Try it's board: a click on a switch or button no port of the design is wired to threw (`pinOf` of null) and is now
  ignored, as on the Board Emulator (`web/js/system-emu-view.js`). Fixes #8144
