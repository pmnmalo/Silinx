In short:

- The state diagram editor: a box dragged on the empty canvas selects the states and transitions within it, Shift + click
  adds or takes off one; the selection moves, is deleted, copied and pasted together, each with one Undo.

In detail:

- **The state diagram editor's selection of several items (Fixes #7707, after the ASM chart's and the Petri net's):** a
  box dragged with the left button on the empty canvas selects the states all within it and the transitions between them,
  Shift (Ctrl, Cmd) + click adding or taking off one, through the drawing editors' shared selection
  (web/js/drawing-select.js, which now drops the other items when the editor selects another one by itself: a click, an
  undo) and their group's edits (core/graph-group.js); the selection dragged together by one of its states (its
  transitions following), deleted (its transitions with it), copied and pasted (every pasted state selected), each one
  Undo; each selected item highlighted, Properties saying how many; live sharing's selection all of them. The left button
  no longer pans the background (the middle button, Space, two fingers, the trackpad do). The MCP's `edit_fsm` takes
  `delete_items` and `move_items` (states by name, transitions by id; `by`). Tests: drawing-select (unit), mcp-fsm, the UI
  test fsm-box-select (new, Portuguese); the user's guide (designing.md).
