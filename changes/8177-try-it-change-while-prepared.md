In detail:

- **Try it: a change saved while a run again is prepared runs again (#8177):** Try it's run records the design as run
  before it reads its pins from disk (`web/js/try-it.js` tryOwn, passed to `web/js/bench-emu-open.js`
  `openSystemEmulator` as `ran`; a run of its own takes it when it starts), no longer when it ends: a change of the pins
  saved after the run had read them, which a check had already read again, was recorded as run and never ran. A change
  saved before the pins are read costs at most one more run. Tests: the UI test emu-refresh holds a run again after it
  has read its pins, changes them, and sees the run again on the new ones. The same race on the bench's drawing's Try it
  is #8405.
