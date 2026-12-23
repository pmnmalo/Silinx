In short:

- **The processor boards' blinky with only the board:** the board's own LED blinks (Pico, Arduino Uno, Nucleo, Blue Pill,
  MSP-EXP430G2ET; the micro:bit's display), with no shield wired.

In detail:

- **The processor boards' examples on a board with no shield (#9790):** blinky lights the board's own LED too, on, off at
  each step, where the board has one the shield leaves free: not the MSP-EXP430FR2433's nor the ESP32 boards'. All of them
  pull their switches and buttons down in the chip, so that they read off with nothing wired, but where the chip has no
  pull-down (the Arduino Uno, the ESP32's GPIO34, 35, 36 and 39). With the shield they do as before. Tests:
  bare-processor-boards, processor-examples-*.
