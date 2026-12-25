In short:

- A Zynq program that waits for a pin, for its UART or for nothing at all simulates far faster.

In detail:

- **A Zynq program's waits are passed (part of #10589).** The PS's default engine, the C interpreter, ran each turn of a loop as
  `while (SR & TXFULL) { }`, `for (;;) { }` or the one of gpio-zynq, a pin read and another written. When a turn changed no register and what
  it read holds its value, the turns after it are now passed (`core/c-interp-wait.js`), as a delay's are. The engine's work for
  0.17 s of gpio-zynq goes from about 9.6 s to 0.6 s, with the same results. A loop that changes a variable, calls a function or
  reads the PL's registers is run whole.
