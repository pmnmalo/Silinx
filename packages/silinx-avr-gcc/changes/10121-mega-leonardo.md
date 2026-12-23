In short:

- **The Arduino Mega 2560 and the Arduino Leonardo:** their sketches are built too, with Arduino's libraries for the
  ATmega2560 and the ATmega32U4.

In detail:

- **Two more chips (#10121):** the boards `arduino-mega` and `arduino-leonardo`. The ATmega2560's `avr6` libgcc and
  avr-libc, startup, header and linker script, the ATmega32U4's startup, library and header, the core's `mega` and
  `leonardo` variants, and the Arduino core, Wire and SPI precompiled for each chip (`arduino/lib/<chip>/`). The
  ATmega328P's files are where they were, and the same.
- **`archivesOf(board)`, `CHIPS` (#10121):** exported; `linkSteps(objs, archives, { board, elf, hex })` takes its board. The
  linker is given its chip's libraries only. A board whose chip the package's files lack is refused by name.
- **The oracle (#10121):** each sketch built for a board of each chip, and one more for each new chip: the Mega's past
  128 KB, called through a pointer and read there; `--board` runs one board's.
