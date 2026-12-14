In detail:

- **The emulator layouts' test reads an RGB LED's own resource (#8400):** since the boards' RGB LEDs are drawn from their
  places (#8363, `rgbPlaces`: each LED's `res` and index in it), the test of the layouts' resources (`test/web-emulator.test.js`)
  counted the Cmod A7's LD0 red, green and blue as `led`'s third to fifth LEDs, and failed (`'led' has 2 pin(s), the drawing
  uses index 2`); it now reads an LED place's `res` first (the Cmod A7's `led0_rgb`, three pins). The drawing was right.
