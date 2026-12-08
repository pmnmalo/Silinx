In short:

- The Cable tool no longer refuses a board pressed right after it is placed ("T1 is no board of the bench"): its
  interfaces' menu opens once the board is saved.
- A board placed on a multi-device project's bench while the bench is being saved is no longer dropped from the saved
  bench for a moment (nor taken for a device removed).

In detail:

- **A board pressed with the Cable tool while its placement is being saved (#7867):** the press waited for the project's
  reload, which was not asked yet (the bench still being written), so it found no node and refused the board; it now
  waits for the boards being placed too, then their reload (web/js/circuit-cables-ui.js). Test: circuit-cable-click (a
  board's save slowed, pressed before it ends: its menu, no warning).
- **A bench saved while a board is placed on it (#7867):** its save took the bench as it was when it began, and wrote
  it after the board's own save, the board missing from the bench on disk (and from the System read from it) until a
  later save, and its change judged against the bench of before, the board taken for a device removed; it is no longer
  written once the bench changed in its editor (checked before its renamed nodes' folders are moved; once they are, it
  is written as it was, with them), and is saved again as it is now, three times at most, then written as it is, said
  in the console, its later changes still to save (web/js/drawings.js, web/js/circuit-node-rename.js). It was
  system-pic24's failure on a busy runner (the terminal's node gone when it was pressed). Tests: circuit-cable-click (a
  board placed while the save's read is slowed: no write of the bench without it after its own, the bench saved clean);
  bench-save-stale (a circuit saved during a running Try it: its model as it was, saved once; a model changed at every
  attempt: three retries, then said, no endless save; a node renamed, the model changed just before or just after its
  folder is moved: the folder moved once, the bench saved clean).
