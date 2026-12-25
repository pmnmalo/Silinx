In short:

- **The PIC18F452 with its peripherals:** `silinx-pic24/pic18` runs a whole device: ports, timers, CCP, USART, A/D converter,
  I2C master, EEPROM and watchdog.

In detail:

- **The PIC18F452's peripherals (#5506):** `Pic18Mcu`, from the PIC18FXX2's data sheet (DS39564C). Its own: the ports with
  their latches (LAT), INT0 to INT2 and the PORTB change interrupt; Timer0 of 8 or 16 bits, Timer1 and Timer3 with their 16-bit
  reads and writes; the two CCP modules on Timer1 or Timer3, CCP2 on RC1 or RB3; the data EEPROM, and the program memory erased
  and written by the program; the watchdog and its postscaler; the clock with the 4x PLL, its start-up after Sleep and the switch
  to Timer1's oscillator. The mid-range's, the same in both data sheets: Timer2, the USART, the A/D converter, the MSSP as an I2C
  master. Not emulated, said when a program turns it on: the MSSP's SPI and slave modes, the Parallel Slave Port, the
  low-voltage detect, the configuration written by the program. Checked against the data sheet only.
