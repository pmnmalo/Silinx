In short:

- The Board Emulator's board fits its frame, also when the frame is small: the whole board is seen rather than cut at
  the bottom (a Nexys2 with the console open). Zoom In / Zoom Out in its toolbar, and Zoom to Fit to go back.

In detail:

- **The emulator's board fitted to its frame (#6816):** web/js/tasks-emu.js fits the board down to 30 % (`MIN_ZOOM`;
  0.7 before, #1999, which cut a tall board in a short frame at the bottom), as before up to 150 %, its aspect kept,
  fitted again when the window, the console, the side panel or the board change. The emulator's toolbar
  (web/js/emulator-toolbar.js) has Zoom In, Zoom Out (a zoom of the user's own, by steps of 1.25 from 0.3 to 3, kept
  when the window changes: `zoomStep`) and Zoom to Fit (the fit again, the default); its status line says the zoom
  ("Zoom 61 % (fit)", `zoomText`). Portuguese. The zoom is the view's alone, so it has no MCP tool. Docs: the user
  guide. Tests: tasks (boardZoom at 0.3, zoomStep, zoomText), UI emu-board-fit (new: blinky-fpga on the Nexys2 in a
  wide, a short and a narrow window, the whole board in its frame and filling it, its aspect kept; refitted when the
  console is made taller or closed and the side panel folded; Zoom In / Out kept when the window changes, Zoom to Fit;
  the Properties panel scrolled to the oscilloscope; Portuguese), UI tasks (the fit's floor), UI emu-board-size.
