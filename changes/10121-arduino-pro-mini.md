In short:

- **Arduino Pro Mini:** a new board (5 V, 16 MHz): its sketches and its assembly built, simulated on the bench with every pin, tried with
  a circuit on a breadboard and programmed through a USB-serial adapter, by the local server or over Web Serial.

In detail:

- **The Arduino Pro Mini (#10121):** its ATmega328P instruction by instruction; its two rows across a breadboard's channel, its A4 to A7
  inside the board, each for a wire; the board drawn with its silkscreen's names and its chip turned, its chip under Show inside. It
  has no USB: where it is programmed the console says that an adapter goes on its serial header, and that it does not tell which
  board is on it. Its bootloader leaves the watchdog on
  after a watchdog reset, so its program does not start again until its power is cut: the bench does the same, with a
  warning that says what to do. The Pro Mini at 3.3 V and 8 MHz is another board, not simulated.
- **Messages on an Arduino's circuit:** "an Arduino Mega 2560" and "an Arduino Leonardo", which said "a Arduino…".
- **Change… to a board whose supply is called VCC (#10121):** the wires of an Uno's 5V go to a Pro Mini's VCC, and back; so do those of
  an example made on it.
