In short:

- A port goes to a part of its kind on the board, or is left unconnected with a warning: the bench no longer shows an
  example's LED on the VGA connector or a digit's anode on the RS-232 port, and the Spartan-3E Starter Kit's four buttons
  are all used.

In detail:

- **A port on a part of its kind, or on none (#8356):** a top port named after a kind of the boards' parts (clk, led, sw,
  btn, seg, dp, an, rx, tx, vga_*) goes to a part of its kind or to a connector's pin, never to another part's
  (`core/board-constraints.js`). New Project from an example on another board no longer puts a display, a serial line or a
  VGA line on spare LEDs, switches or buttons: a port the board has no part for is left unconnected and the console says
  so (the MCP's `new_project_from_example` too). The Spartan-3E Starter Kit's `btn` takes its four buttons, BTN_EAST,
  BTN_NORTH, BTN_SOUTH and BTN_WEST. A constraints file that is another board's (kept when Design Properties changed the
  board and Update Constraints was declined: clock-fpga's LED on the Nexys3's VGA VSYNC, its anode on the Starter Kit's
  RS-232 DTE port) is said by Design Properties, by the bench's Check Circuit and by Check Constraints, in the interface
  and through the MCP (`set_design_properties`, `check_drawing`, `check_constraints`); the browser edition regenerates
  such an example's file. A test checks every board of every family: its parts on no pin twice, Show inside's points on
  its I/O list, a processor board's wiring, every example's ports on parts of their kinds.
