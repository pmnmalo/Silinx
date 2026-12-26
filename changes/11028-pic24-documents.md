In short:

- The Board Emulator's PIC24 follows its documents more closely: a UART turned off needs UTXEN set again, and the RAM above 0x7FFF needs DSRPAG and DSWPAG set first.

In detail:

- **The PIC24's page registers and UART (#11028, #11029):** corrected in silinx-pic24, whose fragments say how.
