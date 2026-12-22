In short:

- **Gowin boards: faster and smaller circuits.** On the examples, 16 to 25 % faster on average, by board, with 26 to 32 % fewer LUTs.
- **stopwatch now fits the Tang Nano 1K.**

In detail:

- **The Gowin's synthesis no longer uses the wide-LUT multiplexers (#9541):** wide functions are made of LUT4s, at every
  Optimization. Most examples are faster; vga is slower (its 25 MHz still met), as is a design whose slowest path is a
  very wide multiplexer. stopwatch, too big for the Tang Nano 1K's GW1NZ-1 before, is built for it.
