In short:

- **Show inside: a board's own chip:** on the bench, Show inside draws the Basys2's FPGA in its real package over the
  board, a connection point on each of the board's LEDs, switches, buttons, display, clocks and connectors, and a wire
  from each chip pin the design's constraints use to the I/O it drives or reads. The wires are read only; a double
  click on the chip opens I/O Pin Planning, where they change.

In detail:

- **A board's chip under Show inside, wired to its I/O (#8225):** `core/board-chip-wiring.js` lists a board's I/O (its
  connectors' pins, then its resources' pins, each package pin once), its chip (the project's device, else the board's)
  and the wires of its device's constraints; `core/board-chip-route.js` places a package's pins over the drawing's chip
  (a BGA's balls on their grid, a QFP's leads on its edges) and routes each wire in horizontal and vertical lines, in
  lanes out of the chip's side; `web/js/circuit-draw-board-chip.js` draws them on the bench's board (the Basys2 first:
  `BOARD_CHIP`), following the constraints file when it changes. A double click on the chip opens the device's I/O Pin
  Planning on the Design page. The MCP's `check_drawing` takes `inside`: a line a board (`Inside basys2 (Digilent
  Basys2): XC3S250E CP132, its pins wired to the board's I/O: B8 → MCLK (clk), …`) and the chip, I/O and wires in its
  data, on a single device's bench and on a multi-device one (Check Bench's).
