In short:

- **A bare Tang Nano 9K, 4K, 1K, 20K, Tang Primer 20K, 25K or GateMate board runs the examples:** a switch or a button that is
  not wired on the header reads as off, instead of holding blinky in reset.
- **The iCEstick's and the UPduino's switches and buttons are wired to GND now**, active low: the examples' constraints and
  their top's levels say so in a new project; a project made before keeps its own.

In detail:

- **The examples' inputs on a header pulled to off (#9752):** the switches, the buttons and the serial `rx` a Gowin board
  or the GateMate Evaluation Board has on its headers or Pmods are pulled by their level in the board's
  table, down when active high, up when active low: a Gowin's input asked for no pull was pulled up, a GateMate's floated. A
  project made before keeps its constraints until I/O Pin Planning's Auto-assign from Board (the MCP's `set_top` with
  `update_constraints`). Tests: header-pulls; the Gowin references made again
  with Apicula's gowin_pack.
- **The iCEstick's and the UPduino's switches and buttons active low, wired to GND, with the FPGA's pull-up (#9752):** an
  iCE40's input has a weak pull-up or none (Lattice's FPGA-DS-02029 and FPGA-DS-02008), so wired to the supply they floated
  with nothing on the header. gates-fpga, a schematic with no level generic, has its switches' inverter (#9753) there. The parts New Project puts on the
  bench for them (#10324) are at the same level: slide switches and buttons to GND on the iCEstick and the UPduino. In Try it a
  switch or a button not wired now starts at 1 on these two boards, which a design made before reads as on: Auto-assign from
  Board and its top's levels (`SW_LOW`, `BTN_LOW`) set to true make it as a new one. Tests:
  header-pulls, board-example-bench, icestick, upduino, example-levels.
