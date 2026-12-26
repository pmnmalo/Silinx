In short:

- On the PIC24 and the dsPIC33, a division interrupted by another division (one in `main`, one in an interrupt) could give a wrong
  result, or a false warning on how many times DIV ran: it gives the right one now.

In detail:

- **The PIC24's and the dsPIC33's emulators (#11054):** what a REPEAT has done is kept when an interrupt is taken and given back by its
  RETFIE, as the chip's registers do.
