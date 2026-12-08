In short:

- C programs written for XC16 can use the registers' bit fields: `LATAbits.LATA0 = 1`, `T1CONbits.TCKPS = 1`,
  `IFS0bits.T1IF = 0`, `IPC0bits.T1IP = 5`.

In detail:

- **The header's bit-field structs (#7815):** Silinx's `p24FJ1024GB610.h` declares each register's `REGbits` struct as
  XC16's headers do (a multi-bit field such as `TCKPS` with its single bits, `TCKPS0` and `TCKPS1`, in a union), and the
  linker script places each one at its register's address (`_LATAbits`). 106 registers' fields (`build/fields.mjs`),
  from silinx-pic24's own data: the ports' pins as the emulator implements them (`TRISA0`, `RA0`, `LATA0`, `ODCA0`,
  `ANSA6`), each interrupt's flag, enable and priority bits by its IRQ (`T1IF`, `T1IE`, `T1IP`), the CPU's and the
  peripherals' control bits (the status register, the interrupt controller, the timers, the UARTs, SPI, I2C, the ADC).
- **Their oracle:** `build/oracle-xc/`'s programs built by XC16 v2.10 on its own headers (`build/oracle.sh`; no code of
  Microchip's in them) and by the package on Silinx's, the same `.hex` at every level (`build/oracle-xc.json`): the
  fields program writes and reads every field (`build/gen-fields-program.mjs`), so each name, position and width is
  XC16's; the bits program runs in the PIC24 emulator (its LEDs). XC16's header has the IOC interrupt's `IOCIP` without
  its single bits, and so has Silinx's.
