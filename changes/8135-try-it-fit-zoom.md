In short:

- Try it's board fits its window, as the Board Emulator's did: as large as fits, smaller on a small screen; Zoom In, Zoom
  Out and Zoom to Fit in its toolbar, its zoom in its status line (#8135).

In detail:

- Try it's boards (the System Emulator) are zoomed to their room (`web/js/tasks-emu.js` fitBoards, the Board Emulator's
  #6816): one board as large as fits, at most 1.5 and at least 0.3 (a phone's to its width); several side by side, their
  largest fitted, never larger than drawn; fitted again when the window, the console or its side panel change. Its
  toolbar has Zoom In, Zoom Out (a zoom of the user's own, kept until Zoom to Fit) and Zoom to Fit, and its status line
  says the zoom, "Zoom 70 % (fit)" (`web/js/system-emu-zoom.js`). Part of #8135
