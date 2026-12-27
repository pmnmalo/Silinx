In short:

- `boardAutoAssign` gives each pin of a UCF its board's I/O standard.

In detail:

- **The board's I/O standards in a UCF (#10539)**: `boardAutoAssign` sets each assignment's `iostandard` to its board's (`iostandard`,
  `pinIostandards`) when the board's device takes a UCF, by the file's assignments before, `kept`: a new file has them, one whose
  pins have none gets none, the user's own is kept. The rule is `standardOnPin`, `withStandards` and `givesStandards`
  (`src/pin-standards.js`), exported for a pin given alone. The other formats' writers are as they were.
- **A bank of two voltages, said better (#10539)**: an I/O with no `IOSTANDARD` beside others of another voltage is the one named,
  with that it is taken as LVCMOS25 and the line that gives it the bank's, whichever comes first; on the Spartan-6 the message names
  the other I/O too.
