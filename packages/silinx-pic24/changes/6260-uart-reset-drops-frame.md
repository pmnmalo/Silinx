In detail:

- **A reset drops the UART's character under way (#6260):** `uart.js`'s `reset()` cleared the shift register without
  cancelling its end, so the character was still said sent (`onTransmit`) after the reset, and its bits, put on the TX
  pin ahead of time (`gb610.js`, PPS or UART5/6's fixed pins), still drove the pin. A reset, UTXEN off and UARTEN off
  now stop the transmitter alike (`stopTx`): the end cancelled, a TX generation that drops the bits to come.
  `test/pic24-uart.test.js`: a reset and UTXEN off mid-frame.
