In detail:

- **The ISE post-place & route test follows the examples' LEDs at the board's level (#8691):** blinky's top takes
  `led_low` since #8481, so the generics its test bench gives it, and test/ise/timesim.test.js passes to XST, are
  `led_low: false` with the others; the test asserted them without it and failed in the nightly ISE run.
