In short:

- **An FPGA example on a board without all it uses:** New Project puts the missing LEDs, switches, buttons and 7-segment
  displays on the project's bench, wired to the board's header pins: Try it shows them and uses them.

In detail:

- **The parts an example uses and the board lacks, on its bench (#10324):** `core/board-example-bench.js`, New Project's (the
  local server's, the browser edition's, the MCP's `new_project_from_example`): each on the header pin the board's constraints
  give its port, at the level the top reads, powered from the board's 3V3 and GND pins (from a supply where its headers have no
  3V3); the console and the MCP say which. The project's board changed (Design Properties, Change…, `set_design_properties`,
  `change_device`), that bench is made again for the new board with its constraints, unless the user has changed it. A board with all of them keeps its bench, the board alone; a project made before too.
