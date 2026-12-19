In short:

- **SSim's status line like the other documents':** fields only (its state while it runs or has stopped, how far a run
  has gone, the marker's delta, the simulated time), no more "Ready"; its names / values divider moves with ← → too,
  and its width is remembered.

In detail:

- **SSim's status line and divider (#8953):** the status line is the documents' (`statusLine()`), its last line,
  fields only: `Running...` and the run's percentage (a run for a time; the progress bar gone), `Stopped at
  <file>:<line>`, `Finished` or `Stopped with an error`, the marker's delta and the simulated time; idle, no state
  (no `Ready`). The names / values divider is ui.js's `splitter` (`web/js/isim-input.js`): dragged, ← → 10 px a press
  when focused, its tip, the values column's width remembered for the next SSim opened; `splitter` takes `step`
  (the keyboard, a separator's role and tip) and `apply` (a size its owner applies, a canvas column's) (`web/js/ui.js`).
