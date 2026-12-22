In short:

- **An Arduino's watchdog emulated:** `wdt_enable` resets a program that hangs, and the watchdog's interrupt wakes one
  that sleeps, at the chip's time-outs (16 ms to 8 s). The console says the first reset.

In detail:

- **The ATmega328P's watchdog (#9393):** its ten time-outs, its timed change sequence, `wdr`, and its interrupt, reset and
  interrupt-then-reset modes, running in every sleep mode, as the datasheet describes them. Its reset puts the I/O
  registers, the peripherals and the pins back as at the start, keeps the SRAM and the EEPROM, sets WDRF in MCUSR and
  starts the program again after the board's 65 ms. The warning that it was not modelled is gone; one says the first
  reset of a run. MCUSR now says a power-on (PORF) at the start.
