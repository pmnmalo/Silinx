In short:

- **The examples on the Papilio One:** their LEDs, switches, buttons and display are on its bench, wired to its wings.

In detail:

- **The Papilio One's wings are free pins for what an example uses and the board has not (Fixes #10935):** the board has a clock and a serial port alone; every
  example now has every port on a pin, and its bench the parts, as on the Spartan-3E Starter Kit's headers. A part is on another pin from one example to
  the next: the bench, the constraints file and the board's Part info say so. A design that uses `wing_a`, `wing_b` or `wing_c` keeps their pins, and a pin given twice is an
  error that names it. A project made before stays as it was. Not tried on a board.
