In short:

- The Petri net editor: a box dragged on the empty canvas selects the places, transitions and arcs within it, Shift +
  click adds or takes off one; the selection moves, is deleted, copied and pasted together, each with one Undo.

In detail:

- **The Petri net editor's selection of several items (part of #7707):** a box dragged with the left button on the empty
  canvas selects the places and transitions all within it and the arcs between them, Shift (Ctrl, Cmd) + click adding or
  taking off one, through the drawing editors' shared selection (web/js/drawing-select.js) and their group's edits
  (core/graph-group.js: the items within a box, moved, deleted with their arcs); the selection dragged together by one of
  its items (its arcs following), deleted (its arcs with it), copied and pasted (the arcs between its items with them,
  every one pasted selected), each one Undo; each selected item highlighted, Properties saying how many; live sharing's
  selection all of them. The left button no longer pans the background (Space, the middle button, two fingers, the
  trackpad do). No MCP tool edits a Petri net's items (write_file does). Tests: graph-group (unit, new), the UI test
  petri-box-select (new, Portuguese).
