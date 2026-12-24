In short:

- **The ESP32-C3 SuperMini:** drawn, on the breadboard and on the bench, its LED live, programmed in MicroPython or C, with its six
  examples in MicroPython (blinky-supermini … uart-supermini).

In detail:

- **The ESP32-C3 SuperMini (#10123):** Nologo Tech's, its pads, its LED (GPIO8, on at 0) and its chip's wiring (Show inside) from its
  maker's pin map, schematic and dimension drawing, its buses MicroPython's own for its chip; none of its pins 5 V tolerant.
  In C its `printf` is on GPIO21, not on its USB socket. Not tried on a real board.
- **Show inside of an ESP32-C3's bare chip:** GPIO0 and GPIO1 wired, whose pins the data sheet calls XTAL_32K_P and XTAL_32K_N.
