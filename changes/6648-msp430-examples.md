In short:

- The MSP430 LaunchPads have the processor boards' six examples, blinky, traffic, stopwatch, clock, lock and uart, on
  the MSP-EXP430G2ET and on the MSP-EXP430FR2433, in C on a shield of LEDs, buttons, switches and an LCD.

In detail:

- **The MSP430 LaunchPads' examples (#6648, phase 6):** `blinky-g2et` … `uart-g2et` and `blinky-fr2433` …
  `uart-fr2433` (core/examples.js PROCESSOR_EXAMPLES.msp430, BOARD_SUFFIX), made by scripts/msp430-examples.mjs: the
  STM32 boards' programs (their main.c, TI's msp430.h; stopwatch's laps in 16 bits for the G2553's 512 bytes of RAM) on
  the ESP32-C3's shield, LD0..LD7 and the LCD on two 74HC595s in a chain (P2.0..P2.2), BTN0..BTN3 and SW0..SW3 on eight
  port pins; shield.c (Timer0_A's milliseconds with the CPU in LPM0, the 74HC595s, the LCD's HD44780, the UART by its
  interrupt) and each LaunchPad's board.c (8 MHz, its inputs, its backchannel UART); their .hex msp430-elf-gcc's. Tests:
  processor-examples-msp430 (the files the generator's, each .hex rebuilt with no warning, Check Bench, each run in
  the emulator with the STM32 boards' expected LEDs, LCD and terminal), processor-examples; docs/SYSTEMS.md.
