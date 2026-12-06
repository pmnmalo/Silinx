In short:

- The Circuit editor selects several items, as the Schematic editor does: a box dragged on the empty canvas, Shift (or
  Ctrl / Cmd) + click to add or take off one; the selection moved, turned, deleted, copied and pasted together.

In detail:

- **A selection of several items in the Circuit editor (#7518):** with the Select tool, a box dragged on the empty canvas
  selects every part and wire all within it (the view is panned by Space, the middle button, two fingers or the
  trackpad, as in the Schematic editor); Shift, Ctrl or Cmd + click adds or takes off one item; a click on one item of
  the selection, not moved, selects it alone. Each selected item is highlighted, the Properties say how many are selected
  (one item's panel as it was). Dragged by any of its items, the selection moves together: the wires between its parts,
  and the selected ones, move whole; a wire to a part not moved follows its end (Keep connections). Delete, R (turned a
  quarter about its first part's pin 1), Cut, Copy and Paste act on the whole selection, one Undo each; a selection's
  copy pasted is selected. Live sharing's selection sends every item. The edits are core/circuit-group.js's
  (`moveItems`, `rotateItems`, `deleteItems`, `copyItems`, `itemsInBox`), checked as the one-item edits (a part landing
  on another's leads refused); the MCP's `edit_circuit` moves, turns, copies and deletes several items in one operation
  (`ids`, a move's `by: [dx, dy]`). Tests: circuit-group (one item's edits against `movePart`, `rotatePart`, `copyParts`;
  the nets kept), mcp-circuit, the UI test circuit-multisel (in Portuguese too).
