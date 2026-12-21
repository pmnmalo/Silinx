In short:

- **A UART's PERR belongs to its character:** it no longer stays set after one character with a parity error.

In detail:

- **PERR kept with each character (#9294):** as FERR, it is that of the character at the top of the receive buffer, and
  reading UxRXREG brings the next one's. A parity error raises the UART's error interrupt, as a framing error does.
  Clearing OERR, which empties the buffer, clears both flags.
