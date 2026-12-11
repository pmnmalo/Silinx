In short:

- I/O Pin Planning opens on the Design page, wherever it is opened from: the Design pane, a device's menu, Implement's
  processes, the pins asked for before Try it or before programming.

In detail:

- **I/O Pin Planning on the Design page (#8085):** I/O Pin Planning (the project's and a multi-device project's FPGA
  node's) and a constraints file opened as text belong to the Design page (`web/js/tasks.js` `taskOfDoc`), no longer to
  Implement's, nor to Emulate's when opened there (#5642). Implement's tree keeps its I/O Pin Planning row, which brings
  the Design page forward; its openers (`openPinPlanner`, `openNodePins`, a device's menu and `[I/O Pins]` tag) no longer
  take a page.
