In detail:

- **examples-compilers fit to the Explorer 16/32's own examples (#6102):** its real-XC16 test asked that each PIC24
  example's own `.hex` show text on the USB-UART and on the LCD. Only uart-fpga-pic24 writes the UART. The five
  Explorer examples #5995 added (blinky, clock, lock, stopwatch, traffic) show their state on the LCD and the LEDs,
  so blinky-pic24, the first of them, failed. The test was skipped without XC16, so nobody saw it.
- **The fix:** a run shows something when it has text, the LCD's text or a lit LED. A new test runs every PIC24
  example's own `.hex` with no XC16, on every pull request that touches them: no warning, and what each shows
  (stopwatch's LEDs dark at rest, uart-fpga-pic24's UART text).
