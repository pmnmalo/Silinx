In short:

- **Silinx HLS:** the C simulation prints a double just below a power of ten with all its digits (`%.17g` of 1e35:
  `9.9999999999999997e+34`), as the compiled program does.

In detail:

- **The C simulation's `%g` and `%e` take the exponent from the value's own digits (#9948):** it came from a rounded
  logarithm, so a value just below a power of ten was printed as that power (`1e+35`) even when the precision asked shows
  the difference. `%#g` keeps the point when no digit follows it (`123456.`), as C's does. The value itself was right.
