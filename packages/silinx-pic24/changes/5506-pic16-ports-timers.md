In short:

- **The PIC16F877A's ports, timers and watchdog:** `silinx-pic24/pic16`'s `Pic16f877a` runs a `.hex` with its pins and
  its time.

In detail:

- **The PIC16F877A as a device (#5506):** `Pic16f877a`, the core with its clock (up to 20 MHz), from the data sheet
  (DS39582C): PORTA to PORTE with their TRIS (a read is the pins' levels, a write the latch), the analog pins of ADCON1,
  RA4's open drain, PORTB's pull-ups, RB0/INT's edge and the PORTB change interrupt; Timer0 and the prescaler it shares
  with the watchdog, Timer1 (internal, or counting RC0's or RC1's edges, in Sleep too when it is not synchronised), Timer2
  with its period and postscaler; the watchdog at its typical 18 ms. Said when a program uses them: the pins that
  low-voltage programming or the debugger takes, the Parallel Slave Port, not emulated, and the watchdog's reset.
  Checked against the data sheet only, not yet against MPLAB X's simulator.
