In short:

- **blinky-fpga's moving light on the LEDs the board has:** it turns back at the last one, the sixth on the Tang Nano 20K,
  instead of going on where there is none.

In detail:

- **blinky-fpga's moving light keeps to the board's LEDs (#10321):** a generic of its top, `LED_COUNT`, written for the board as
  its clock is (`core/board-generics.js` `boardLedCount`): the board's own when they are four or more, eight where a header takes
  the others; a change of board writes it again. A project made before keeps its files.
