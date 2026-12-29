In short:

- **CrossLink-NX LIFCL-17 in the UWG72 package:** its chip is drawn with the balls it has; five of its I/O pins, E4, E5, F4, F5
  and F6, had no place to wire.

In detail:

- **The LIFCL-17's UWG72 drawn as Lattice's pinout file gives it (#11573):** eight rows, A to H, of nine balls. It was drawn by
  its count, nine rows with an empty centre: without D4 to F6, and with a row J the package has not. A circuit's wires on rows A to
  H stay on their balls; one on row J reaches no pin. Check Constraints now says a name the package has not, as in the other
  packages. A test compares every package's drawing with its I/O pins and with its count.
