In detail:

- **A PIC24's UART turned off (#11029):** clearing UARTEN clears UTXEN and UTXBRK as well as the errors, and sets RIDLE; on again, it
  sends once the program sets UTXEN (DS39708B section 21.4.2).
