In short:

- **Try it on the Arduino Leonardo runs several times faster**: its bench took steps 50 times shorter than it needed.

In detail:

- **A board's own SCK pin with nothing wired to it no longer makes its bench step at 20 ns (#10759, `core/bench-circuit.js`):**
  the wires of a circuit answer in 20 ns, not in 1 µs, for an SPI clock, and any pin named SCK or SCLK counted, also that of
  the Leonardo's ICSP header and of the OrangeCrab. It counts now only when something is wired to it, other than a probe or
  a meter: an SPI part by any pin of a device, or another device or a chip on a board's own SCK. The console then names the
  board (`for the SCK wired on leo`), which it called an SPI part.
