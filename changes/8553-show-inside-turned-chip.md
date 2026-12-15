In short:

- **Show inside on a turned chip:** a board whose chip is turned on its PCB (the STEP MXO2, the Arty A7, the iCEBreaker,
  the UPduino) shows the chip's inside turned with it, over the chip, its nets landing on the right balls.

In detail:

- **Show inside follows the chip's turn (#8553):** a board's chip description (core/board-chip-*.js) carries the turn its
  drawing gives the chip (`rot`, and a `mirror`), and its package, balls and leads are drawn turned about the chip's
  centre (core/board-chip-route.js turnPoint, turnedBox), the wires leaving the box the turned chip covers: the STEP
  MXO2's, the Arty A7's and the iCEBreaker's 45 degrees, the UPduino's a quarter turn back (its chip's place a half pixel
  up, where its drawing turns it). A test checks every board's drawn turn against its description.
