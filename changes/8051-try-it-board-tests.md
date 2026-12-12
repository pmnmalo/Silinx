In short:

- Try it's board marks its chip as the board's variant's (an Arty A7-100's XC7A100T, a Zybo Z7-10's XC7Z010), and its
  switches' and buttons' tips are in Portuguese (#8164).
- Try it runs a project on the iCEstick (and the iCEstick + VGA) on its board (#8174).

In detail:

- The Board Emulator's board-drawing UI tests (emu-boards, the Zynq's, MachXO's, Arty's, Tang's, iCEstick, ColorLight,
  UPduino, Cmod A7, Terasic, Real Digital, Arty S7 / EDGE, 7-series, the boards' ids) run on Try it of the project's own
  device (`test/ui/try-device.js` `tryOwn`), before engine A is removed. Part of #8051
- Try it's board passes its variant's device to the drawing (`web/js/system-emu-view.js`): it drew the board's first
  chip. Part of #8051
- Try it's tips, `SW0: sw<0> (P11)` and `SW7: not connected` with their action, have a Portuguese pattern
  (`web/js/i18n.js`); `test/try-board-tips-i18n.test.js`. Fixes #8164
- Try it on a project of a board with no bench part (the iCEstick, the iCEstick + VGA), whose bench holds its chip
  (#6840), said `its board is not on its bench` and ran nothing: `core/project-system.js` `singleBenchSystem` takes that
  chip as the board's node; `test/chip-node.test.js`. Fixes #8174
- The ESP32 DevKitC's Try it test (`test/ui/system-esp32.test.js`) expects the board at its new size: fitted to Try
  it's room, its side panels folded while it runs (#8138). Part of #8051
