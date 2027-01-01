In short:

- **The debugger on the PIC32's C:** breakpoints on its lines, steps, its variables, registers and call stack, on the Explorer 16/32
  with the PIC32MX360F512L.

In detail:

- **A PIC32's C in the debugger (#12187):** Simulate stops at the lines of its C, steps into, over and out of its functions, an interrupt's
  too, and shows its call stack, its memory by its variables' names and its registers; its variables and registers are in the waves,
  two variables of one name in two files with their file (`lib/u.c:n`). A
  jump and its delay slot are one step. The MCP's `simulate` and `try_it` stop and step there too. A `.hex` made elsewhere has no lines:
  a run with breakpoints in its folder warns that they are not used.
