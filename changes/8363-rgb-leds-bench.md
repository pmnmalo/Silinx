In short:

- **RGB LEDs on the bench:** the Arty A7's, Cmod A7's, Arty S7's, Zybo Z7's, Arty Z7's, Boolean's, Urbana's and
  STEP-MXO2's RGB LEDs are drawn on the bench and light up in Try it.

In detail:

- **The boards' RGB LEDs drawn from their places (#8363):** each was put by hand by its board's emulator layout, so the
  bench (which draws a board's places) had none; they are places now (`rgbPlaces`, `web/js/emulator-pcb.js`: red, green and
  blue, numbered after the board's LEDs), drawn and lit by the bench's Try it as every LED. The Tang Nano 20K's WS2812, a
  serial LED, is #8368.
