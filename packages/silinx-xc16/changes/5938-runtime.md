In short:

- `<libpic30.h>`'s delays, `__delay32`, `__delay_ms` and `__delay_us`, take the cycles XC16's take.
- `#pragma config` sets the configuration words by XC16's names and values (`#pragma config JTAGEN = OFF`).
- A program with no initialised data starts: its crt0 no longer read the reset's jump as data to copy.

In detail:

- **libpic30's delays (#5938):** Silinx's own `libpic30.a` (`build/libpic30/delay32.s`, assembled by `build/libpic30.mjs`, a
  step of `build.sh`; Microchip's libpic30 is not in the source) and `<libpic30.h>`, which the driver links (`-lpic30`):
  `__delay32(n)` takes `max(n, 12)` instruction cycles from its CALL to its RETURN, as XC16's does; `__delay_ms(d)` and
  `__delay_us(d)` are XC16's macros on the program's `FCY`. The oracle's `delays` program times 28 delays with Timer1 at
  every level: the package's counts are XC16's own (`build/oracle-libc.json`).
- **`#pragma config` (#5938):** the PIC24FJ1024GB610's nine configuration words and 36 settings, with their values and
  XC16's aliases (`build/config.mjs`, written as `bin/config/24FJ1024GB610/configuration.data`, the file XC16's cc1 reads
  for them), checked against the PIC24 emulator's table of the words. 17 programs (`build/oracle-config/`: every value of
  every setting, a number for `BSLIM`) build at every level to XC16's own `.hex` and messages (`build/oracle-config.json`);
  a name or a value unknown, a setting set twice and a number too wide give cc1's errors; a program setting
  `JTAGEN = OFF` and `FWDTEN = OFF` runs in the emulator.
- **The drawings' C (#5938):** the C that Silinx generates from 9 reactive drawings (a traffic light, timers, an alarm,
  edges of each kind, a blink), with their `main.c`, builds at every level with no warning to XC16's own `.hex`
  (`build/oracle-reactive.json`), and runs tick by tick as the model does.
- **crt0 with no `.dinit` (#7881):** a program with no C data to initialise has no `.dinit`, the linker's
  `__dinit_tbloffset` and `__dinit_tblpage` 0; crt0 read the program memory's start, the reset's GOTO, as records, and the
  program did not run. crt0 now skips `__data_init` when the table's address is 0. The oracles were rebuilt on it: every
  `.hex` XC16's.
