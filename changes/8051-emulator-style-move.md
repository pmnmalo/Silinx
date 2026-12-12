In detail:

- **The boards' look and Yosys out of the Board Emulator (#8051 phase 6b):** `injectStyle` and `makeDigit` (the style
  of a board's parts and layouts, its 7-segment digit) moved, as they are, to `web/js/emulator-style.js`, and
  `emulatorYosys` (the compiled engine's Yosys) to `web/js/emulator-yosys.js`, so that removing the Board Emulator
  (`web/js/emulator.js`) leaves what Try it, I/O Pin Planning, Verify and the exercises use. `web/js/emulator.js`
  exports them as before; no behaviour changes. Test: test/ui/emulator-style.test.js.
