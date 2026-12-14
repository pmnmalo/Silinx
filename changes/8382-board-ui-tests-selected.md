In detail:

- **A board's change runs the UI tests that count its parts (#8382):** a pull request that changes a board's description,
  its drawing or its art (`core/boards*.js`, `core/circuit-boards.js`, `web/js/circuit-draw-board*.js`, the Explorer's and a
  processor board's drawing, `web/js/emulator-*.js`) now runs every UI test that counts the parts of a board's drawing
  (circuit-board-look, cmod-a7, emu-boards, emu-realdigital…), and a change of the bench's boards the parts panel's test
  (`scripts/related-tests.mjs`, `BOARD_SOURCES` and `BOARD_COUNTS`): three pull requests had passed and broken them on
  main, as none of these tests imports a board's module. Test: related-tests.
