In short:

- The message centre's command line opens the command palette with the typed text again, not an empty search.

In detail:

- **The command line's text in the palette (#8310):** since #8219's phase 3, the palette opens only once the bench's
  drawings are listed, and the command line looked for the palette's input before it was open. `showPalette(query)` now
  puts the text in the input itself, once the palette is open. `test/ui/tasks.test.js`'s message centre test, which failed
  on main, covers it.
