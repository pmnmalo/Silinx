In short:

- **The PIC16F877A's serial port:** `silinx-pic24/pic16` sends and receives on RC6 and RC7, and `Pic16Node` runs a `.hex`
  with its pins' changes given and returned in time.

In detail:

- **The USART's asynchronous mode (#5506):** from the data sheet (DS39582C section 10): the baud rate generator, 8 or 9
  bits, TXIF and TRMT, the two-word receive FIFO with RCIF, FERR and OERR, the address detect, stopped in Sleep. Said when
  a program does it: TXREG written before its last word was taken, a word lost to an overrun, a synchronous mode turned
  on (not emulated).
- **`Pic16Node` (#5506):** the device's `run(t1, inputEvents)`, as `Pic24Node`'s: each input at its own cycle, the outputs'
  changes with their times, the log's messages.
