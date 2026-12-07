In short:

- A drawing's code or HDL you deleted (in the Files view, for example) is shown as not made on its badge; a click on
  the badge makes it again and opens it, and Simulate, Emulate, Build and Check Syntax make it first.

In detail:

- **A drawing's missing target (#7708, the maintainer's: the user deleted it, in the Files view for example):**
  - A processor node's drawing whose C or MicroPython was deleted (the Files view, the MCP's delete_file, the disk)
    keeps it deleted as the project is read, its [C], [C++] or [Py] badge marked not made.
  - Its badge, clicked, makes its code and opens it, said; a drawing with errors says them and opens the drawing
    (web/js/drawing-target-ui.js, loaded when used).
  - The check before a flow makes a processor node's drawing's missing code first and says so (core/drawing-sync.js
    checkDrawings' `make`, adoptDrawing's `deleted`): Check Syntax and every FPGA run, Simulate Bench, Emulate Bench and a
    node's Build (web/js/drawing-check.js drawingsBeforeFlow), and the MCP's flow tools.
  - A file changed by hand is kept in a version first, as #7647 keeps it; a file of its name in its way is never
    overwritten, said.
  - The MCP's new `make_target` makes a drawing's target, its HDL, C or MicroPython.
  - An FPGA drawing's deleted HDL keeps its behaviour of #231: made again as the interface reads the project; the flows'
    check leaves it as before, and make_target makes it.
