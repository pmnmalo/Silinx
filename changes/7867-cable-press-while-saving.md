In short:

- The Cable tool no longer refuses a board pressed right after it is placed ("T1 is no board of the bench"): its
  interfaces' menu opens once the board is saved.

In detail:

- **A board pressed with the Cable tool while its placement is being saved (#7867):** the press waited for the project's
  reload, which was not asked yet (the bench still being written), so it found no node and refused the board; it now
  waits for the boards being placed too, then their reload (web/js/circuit-cables-ui.js). Test: circuit-cable-click (a
  board's save slowed, pressed before it ends: its menu, no warning); it was system-pic24's failure on a busy runner.
