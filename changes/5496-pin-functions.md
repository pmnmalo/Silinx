In detail:

- What each pin of a processor board can do (GPIO, ADC, PWM, the UARTs', SPIs' and I²Cs' signals), told once in
  `core/board-functions.js` from the tables the bench's engines run by, each chip's its own, and what the bench's run
  does not do said. The PICDEM 4's RA5 is an input only, by its PIC16F628A's data sheet: a GPIO's output on it is an error
  of Check Bench (part of #5496).
