In detail:

- **The ISE post-place & route test reads blinky-fpga's generics from the example (#10686):** it listed all of them, so
  `LED_COUNT` (#10321) made it fail before ISE ran, as `LED_LOW` had (#8691). It now checks only the three that make the
  design quick to simulate (`DIV`, `DEBOUNCE`, `REFRESH`) and gives ISE all that the test bench gives.
