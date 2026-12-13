In short:

- **The micro:bit, the MSP430 LaunchPads and the Nucleo on the bench:** their own LEDs and buttons are drawn and live in Try
  it: the micro:bit's display and its buttons A and B, the LaunchPads' LEDs and buttons, the Nucleo's B1.

In detail:

- **The processor boards' own parts live on the bench (#8366):** `web/js/circuit-draw-mcu.js` draws them where the boards'
  drawings have them: the micro:bit's 25 LEDs lit at their brightness and its A and B, the G2ET's D1, D2 and RGB D3 and S1,
  the FR2433's LED1, LED2, S1 and S2, the Nucleo-F401RE's B1. A button pressed on the drawing is held as the System
  Emulator's: a LaunchPad's and the Nucleo's for their processor's real press, the micro:bit's A and B low on their pins
  while held. `test/board-drawn-parts.test.js` lists no processor board's gap any more.
