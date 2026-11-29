In detail:

- **The browser edition's MachXO3LF programming test opens blinky-fpga (#6421):** the test of #6200, merged next to
  the examples' rename (#6180), still asked the New Project Wizard for the example `blinky`, which is now
  `blinky-fpga`: no example was chosen, and the test waited a minute for a project with no top. It opens
  `blinky-fpga`, and the test's wizard checks the example and the board chosen, so a name not in the lists fails at
  once.
