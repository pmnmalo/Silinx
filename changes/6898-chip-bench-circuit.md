In short:

- **An example with no board gets its circuit:** New Project from an FPGA example with the board left at None Specified
  puts the device's chip on its bench and, around it, the parts the example needs, a clock, switches, buttons, LEDs and
  7-segment displays, each wired to its pin.

In detail:

- **A bench around the chip (#6898):** New Project from an FPGA example with no evaluation board makes its bench the device's
  chip (#6840) and around it what a board would give the example's top (core/chip-bench.js): a clock source on its clock,
  a logic switch on each switch's bit, a push button on each button's (from +5 V, a pull-down on the chip's side), an LED
  on each other output's bit (its cathode on GND), and 7-segment displays, common anode, for its segments and digit
  enables (seg, dp, an), each labelled with its port and wired to the pin the example's constraints give it when the
  package is the example's (another package's parts placed, not wired, and said). The top's levels follow the parts,
  active high (BTN_LOW, SW_LOW, AN_LOW false). The console says what is on the bench. The wizard shows the example's
  board chosen; None Specified now means no board (before, the example's). The same in the server's and the browser
  edition's New Project (server/projects.js, web/js/project-store.js) and the MCP's `new_project_from_example` (board
  `none`). Every FPGA example's bench checks clean. Docs: PROJECT.md. Tests: chip-bench (new: each port on its LOC's
  pin, the displays' segments and commons, the supply, every example, another package, the browser edition's),
  circuit-chip (the server's New Project, the MCP's board none, Check Circuit's warnings), UI chip-bench (new: the
  wizard, the bench opened, the console's line; another package's warning).
