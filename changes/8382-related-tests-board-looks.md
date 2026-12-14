In detail:

- **A pull request that changes a board's drawing runs the UI tests that draw the boards (#8382):** `scripts/related-tests.mjs`
  selects `test/ui/circuit-board-look*.test.js` and `test/ui/circuit-parts-panel.test.js` when a board's description or drawing
  changes (`core/boards*.js`, `core/circuit-boards.js`, `web/js/circuit-draw-board*.js`, the Explorer's, shields' and MCUs'
  drawings, `web/js/emulator-*.js`), and an emulator's drawing (`web/js/emulator-cmod-a7.js`) its board's UI test
  (`test/ui/cmod-a7.test.js`, `test/ui/emu-realdigital.test.js`): those tests load the drawings in the page, through no import
  of theirs, so two pull requests broke them unseen.
