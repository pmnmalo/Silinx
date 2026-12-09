In short:

- **New Project from an example keeps your board and language:** choosing an example no longer switches the
  Evaluation Development Board to the Basys2 and the Preferred Language to the example's; the example is made for the
  board, device and language you chose, its drawings in that language.

In detail:

- **An FPGA example follows the chosen device and design flow (#7930):** New Project leaves the board, the device and the
  Preferred Language as the user set them when an example is chosen, in either order (#6270's and #6898's example's own
  replaced); the project is made in that language by `core/example-language.js` exampleInLanguage: its drawings' HDL made
  again in it, its HDL written by hand kept as the example has it (a VHDL file in the example's own standard), the
  console saying both. The MCP's `new_project_from_example` takes `language` (default: the example's own) through the
  same function.
