In short:

- **Arduino Mega 2560:** a new board, beside the Uno and the Nano: its sketches and its assembly built, simulated on the bench with
  every pin of its headers, its four serial ports, SPI and I²C, tried with a circuit and programmed on the real board by the
  local server.

In detail:

- **The Arduino Mega 2560 (#10121):** its ATmega2560 instruction by instruction, its 256 KB of flash and its 22-bit program
  counter, its six timers, four USARTs, ADC of 16 channels and their differences, 4 KB of EEPROM, sleep modes and watchdog, with
  its bootloader's time; the board drawn with its real headers and holes, the Multi-function Shield on them, its chip under Show
  inside; its SDA and SCL pulled up as on the board. The assembler and the code editor know its registers and its instructions
  (`elpm`, `eicall`, `eijmp`). Its real board is programmed by arduino-cli on the local server; Web Serial says it is not for it.
- **Change… from an Uno or a Nano to a Mega 2560, or back:** the firmware built for the old chip goes to the trash and the next
  build makes the new one's; a `.hex` of your own is kept, with a warning to build it again.
