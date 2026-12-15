In detail:

- The Board Emulator's DOM board layouts removed (#8540, after #8372 phase 6 removed their last view): each board's
  `…Layout` function, its parts' style and its breadboard kit (the Tang, GateMate, MachXO, iCE40, OrangeCrab, Colorlight
  and ULX3S boards' modules on their headers), their registry `emulator-layouts.js`, `emulator-pmods.js` and
  `emulator-pcb.js`' frame and placing (`boardFrame`, `putPlaces`); each board keeps its art and its parts' places, which
  the bench draws, as before. `injectStyle()`'s sheet keeps only what the Try it panel's boxes (the Watch, the VGA monitor,
  the serial terminal) and a board drawing's art use.
- The names of the Board Emulator's log and hints nothing makes any more left out of the console's following
  (`messages.js`, `messages.css`) and of a run's print (`circuit-print-run.js`).
- Their tests on the bench's registry (`web/js/circuit-draw-board.js`): every board's drawing, its ids (`emulator-pcb-ids`),
  its places' resources and every LED, switch, button and digit placed but the header kits' (`web-emulator`), every board
  with its drawing (`registries-agree`, `emu-boards`).
