In detail:

- **Auto-assign from Board by the parts' kinds (#8356):** `boardAutoAssign` gives a bus with no resource of its name its
  group's one-pin resources one after another (a Spartan-3E Starter Kit's `btn` on BTN_EAST, BTN_NORTH, BTN_SOUTH and
  BTN_WEST, each pin with its resource's pull); by direction, a port named after a display, a VGA line, a serial line or a
  clock no longer goes to a switch, a button or an LED: it is left unmatched.
