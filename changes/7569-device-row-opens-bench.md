In short:

- A device's or a board's row double-clicked in the Design pane opens the bench with that part selected, in the middle of
  the view, its properties shown.

In detail:

- **A device's row double-clicked (#7569):** it opened the bench as a whole (a single device's row: its top module). It
  now opens the bench's Circuit editor with the device's part selected and brought to the middle of the view (the parts'
  or the components', the editor's `reveal`), its Properties panel shown, unfolded when folded (#7568's), as its
  Properties… does. Test: the UI test device-row-open (two devices in turn), which fails before.
