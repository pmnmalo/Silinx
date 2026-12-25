In detail:

- **The Explorer 16/32 programmed by its PKOB4 (#10566):** its build plan and its Build named a PICkit, which the board does not
  need: its own programmer, the PKOB4, is on it.
- **The MCP's `run_process` names every compiled microcontroller (#10566):** `node: *` was said to be every Arduino and PIC24,
  and a refused `toolchain` left out the PIC16's compiler.
