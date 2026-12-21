In short:

- **AVR assembly, wrong registers fixed:** 20 of the ATmega328P's register names (TCCR0A, OCR0A, SPCR, SPDR, SMCR,
  EEDR…) were assembled to another register's address, in the program for the real board too. Build again an assembly
  program that uses them.
- **An Arduino's `sleep`, timers and input capture emulated as the chip's:** `sleep` stops the program until an interrupt
  wakes it, a fast PWM at 0 is a spike and not always on, and timer 1's input capture works.

In detail:

- **The AVR assembler's register names (#9299):** TCCR0A, TCCR0B, TCNT0, OCR0A, OCR0B, SPCR, SPSR, SPDR, EEDR, EEAR,
  EEARL, EEARH, GTCCR, GPIOR1, GPIOR2, ACSR, SMCR, MCUSR, MCUCR and SPMCSR were 0x20 too low (`out TCCR0A, r16` wrote
  DDRB) and OSCCAL was missing: `scripts/avr-symbols.mjs` corrected, every name tested against the datasheet's table.
- **The ATmega328P's sleep modes (#9299):** `sleep` did nothing in the emulator; the six modes are modelled, with what
  wakes each and its start-up time, and the instruction after `sei` runs before a pending interrupt. The watchdog's
  warning says that it wakes nothing either.
- **Its timers (#9299):** a fast PWM output is high OCRnx + 1 timer clocks of its period (OCRnx 0 was a 100 % duty, the
  others one clock short); in CTC a TOP lowered below the count is missed, the count wrapping at MAX; timer 1's input
  capture (ICR1, ICF1, its interrupt, its noise canceler); a flag of TIFRn cleared no longer clears the others.
