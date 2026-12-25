In short:

- On the DE10-Lite, the DE10-Nano and the DE0-Nano, *Try it* of the board alone no longer holds the buttons on its header
  pressed: the clock starts at 00.00, and the lock and the self-test run.

In detail:

- **The parts on a board's header at the design's level (#10608):** the buttons, switches, LEDs and digit enables that
  *Try it* makes on a board's header pins are active low or high as the design's top is given (`BTN_LOW`, `SW_LOW`,
  `LED_LOW`, `AN_LOW`), as the bench's parts are. They were always at one level, so the buttons read as pressed at rest
  on a board whose own buttons are active low.
