In detail:

- **remove-module waits for the Design pane's rows after Undo (#8590):** the drawing's link to its HDL file is set again
  before the Design pane draws the module's row; under CI's load the test read the rows in between. It now waits for
  the rows, then asserts them as before.
