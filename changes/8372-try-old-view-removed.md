In short:

- **Try it**: the old Try it view, the System Emulator's document with its boards drawn apart from the bench, is gone:
  every Try it runs on the bench's drawing, its controls on the Try it bar and its boxes in the Try it panel.
- **Following a shared project**: a follower, and the MCP's `follow_project`, no longer get the owner's boards of that
  view (its "Their Board Emulator…" line and its `ownerActivity.emu`); the owner's Try it on the bench is followed as
  before.

In detail:

- The old Try it view removed (#8372 phase 6, its last step): its `sysemu:` document (`openSystemEmulator`), its boards'
  DOM drawings and parts (`emulator-board.js`, `emulator-touch.js`, the processor boards' `…Layout` functions,
  `emulator-microbit.js`, `emulator-paint.js`), their fit and zoom (`tasks-emu.js`, `bench-emu-zoom.js`), its modules'
  Show menu (`emulator-modules.js`), its Print (`emulator-print.js`), its header pins' menu (`web/js/bench-emu-pins.js`;
  `core/bench-emu-pins.js` stays, the MCP's and the stimuli's) and #7926's `system-emu-*.js` aliases of those modules;
  `try-it.js`' test-only `emu` option. `bench-emu-view.js` keeps only the bench's run (its controls, its panels), and
  `bench-emu-open.js` only its preparation (`prepareBenchRun`, `designNow`, `circuitsOf`).
- Live sharing's `emu` channel removed with it (`collab-emu.js`, `core/collab-emu.js`): `follow_project`'s
  `ownerActivity` has no `emu` any more, and its text no "Their Board Emulator…" line; an older page's channel is left
  out. The bench's Try it is followed through the `try` channel, as before (#8478).
- The micro:bit's sensors' controls styled in their box of the Try it panel (#8536: their rules were the old view's).
- Its tests: `try-modules` and `emulator-modules` (the old view's Show and modules mounted alone) and `collab-emu` retire
  with it; the processor boards' drawings checked on the bench (`registries-agree`); the specification and the user
  guide say what the bench does.
