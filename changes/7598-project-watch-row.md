In detail:

- **UI test project-watch passes again (#7598):** since #7576 a module's row in the Design pane names no file, so the
  test's look for the new module's row in the pane's whole text (its label then next to its badges') timed out; the row
  is now found by its label, as the other UI tests find theirs.
