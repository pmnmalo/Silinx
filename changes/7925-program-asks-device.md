In short:

- Program on a bench of several devices asks which one to program (or every one, Program All), instead of opening the
  project's own iMPACT page; with one device on the bench, it programs that one.

In detail:

- **Program asks which device (#7925):** the toolbar's and the menu's Program, with no device chosen on a bench of
  devices each in its folder, programs the device alone and asks in a dialog when there are several (each device, or
  Program All), never choosing one on its own; the MCP's `program_board` with no `node` does the same, refusing with
  the list of the bench's devices when there are several. Program All stays the explicit choice of every device.
