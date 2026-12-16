In short:

- **The Schematic editor's messages in the console:** a short of two named nets, an invalid or reserved name, a move
  that changed the connections and Rearrange's notes are lines of the console (its Errors and Warnings tabs, its
  history), no longer a box over the drawing that was gone after a few seconds.

In detail:

- **The Schematic editor's messages are the console's (#8599):** its `flash()` hands each message to the host's
  console (`web/js/sch-messages.js`: `ERROR: <file>: …`, `WARNING: <file>: …` or `<file>: …`, drawn in the interface's
  language) instead of the `.se-hint` box over the canvas, which is removed; its refusals (a short of two named nets,
  an invalid or reserved net or marker name, a marker's name taken, a bus tap's MSB below its LSB) are errors, the
  Errors tab in front; a move that changed the connections a warning, the Warnings tab in front; Rearrange's and Try
  it's notes lines of their own. The read-only schematic views (a truth table's, a state diagram's, the RTL view, a
  symbol's composition) say theirs in the console too. Portuguese for "Invalid net name" and "An I/O marker named …
  already exists".
