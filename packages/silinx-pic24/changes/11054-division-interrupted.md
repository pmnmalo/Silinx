In short:

- A division interrupted by another division, a handler's, could give a wrong result on the PIC24 and the dsPIC33: it is right now.

In detail:

- **A REPEAT interrupted by a handler with a REPEAT of its own (#11054):** a division interrupted before its first turn gave a wrong
  quotient (0 for 100000 / 7), and later a false warning on how many times DIV ran.
