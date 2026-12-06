In detail:

- **UI test circuit-nested passes again (#7600):** since #7576 a module's row in the Design pane names no file, its file
  in its tip, so the test's look for `(leaf.circ.json)` in the row's text failed; the row's label is now checked by itself
  and its file by its tip.
