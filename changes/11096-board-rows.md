In detail:

- **A processor board's facts in its row (#11096, the programming audit's phase 5):** the names of its node, its memories, its
  USB identities, its examples' suffix and its LED's name are in its row of `core/boards-mcu.js`, no longer in a table each of
  `core/processor-board.js`, `core/circuit-cables.js`, `core/mcu-memory.js`, `core/bench-usb.js`, `core/examples.js` and
  `web/js/circuit-draw-tips.js`. A new test, `test/processor-board-rows.test.js`, says which boards have each fact and why one has
  not. Nothing changes in use.
