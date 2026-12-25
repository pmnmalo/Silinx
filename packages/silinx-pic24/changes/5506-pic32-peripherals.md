In short:

- **The PIC32MX360F512L's peripherals:** `silinx-pic24/pic32` runs the chip, not its core alone: ports, timers, UARTs, SPI, A/D.

In detail:

- **The PIC32MX360F512L's peripherals (#5506):** the interrupt controller, the ports and their change notification, the
  oscillators, the PLL and the change of clock, Timer1 to Timer5, UART1 and UART2, SPI1 and SPI2, the A/D converter, the
  watchdog and the resets, Idle and Sleep. The bits are on the pins; a character, a word or a voltage can be given whole
  (`uarts`, `spis`, `adc`). A register of a peripheral that is not there reads 0 and ignores writes, said by its address.
