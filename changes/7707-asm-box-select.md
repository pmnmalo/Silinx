In short:

- The ASM chart editor: a box dragged on the empty canvas selects the boxes within it (Shift adds them), as in the
  Schematic and Circuit editors; the background pans with Space, the middle button, two fingers or the trackpad.

In detail:

- **The ASM chart editor's box selection (part of #7707):** a box dragged with the left button on the empty canvas (no
  longer Shift's alone) selects the boxes all within it (no longer those whose centre is), Shift (Ctrl, Cmd) adding them
  to the selection, a click on the empty canvas clearing it, through the drawing editors' shared selection
  (web/js/drawing-select.js; web/js/asm-pointer.js). Its group move, Delete, copy and paste, each one Undo, as they were;
  the left button no longer pans the background (Space, the middle button, two fingers, the trackpad do). No MCP tool edits
  an ASM chart's boxes (write_file does). Tests: the UI test asm-box-select (new, Portuguese).
