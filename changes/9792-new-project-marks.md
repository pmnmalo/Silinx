In short:

- **New Project says which examples show nothing on the board alone:** those whose LEDs, display and other outputs are all on
  the board's headers are marked in the Example list, and still offered.

In detail:

- **New Project's examples marked (#9792):** with an FPGA board chosen, the Example list says "(shows nothing on this board alone)"
  after an example none of whose outputs is on a part of the board's own (every one on the Tang Nano 1K, every one but gates-fpga on the Tang Nano 4K, all but
  uart-fpga on the Tang Primer 25K and the Papilio One, vga-fpga where there is no VGA connector). One rule computed from the
  board's table, `core/bare-board.js`, loaded when New Project is open. The MCP's `list_examples` takes a `board` and says
  the same (`showsNothing`, `mark`), and so does `new_project_from_example`. vga-fpga on the CrossLink-NX Evaluation
  Board + VGA, whose clock is slower than a pixel's 25 MHz and which makes no other for the pixels, says "(no picture: its 12 MHz clock is slower than a pixel's)" instead. Tests: bare-board, mcp-example-marks, ui/new-project-marks.
