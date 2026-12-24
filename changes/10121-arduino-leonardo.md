In short:

- **Arduino Leonardo:** a new board: its sketches and its assembly built, simulated on the bench with its own USB (what `Serial` prints,
  and what you type to it, in the board's terminal), tried with a circuit and programmed on the real board by the local server.

In detail:

- **The Arduino Leonardo (#10121):** its ATmega32U4 instruction by instruction; its USB controller, with a computer that reads its
  descriptors and opens its serial port; its fast timer 4 with its PLL and dead times, timers 0, 1 and 3, `Serial1`, SPI on the ICSP
  header, I²C, its 12 analog channels, EEPROM, sleep modes and watchdog; the board drawn with its real headers, its ICSP header
  and its holes, the Multi-function Shield on them, its chip under Show inside. The assembler and the code editor know its registers.
  Its real board is programmed by arduino-cli on the local server; Web Serial says it is not for it.
