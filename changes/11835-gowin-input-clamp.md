In short:

- On the Gowin boards but the Tang Primer 25K, the inputs have their PCI clamp on, as with Gowin's own tools: never drive an input above its
  bank's voltage.

In detail:

- **The Gowin inputs' PCI clamp is on (#11835)** on the Tang Nano boards and the Tang Primer 20K, as Gowin's tools write it; it was off, with no
  word. It protects the pin by passing a voltage above the bank's on to its supply. `PCI_CLAMP=OFF` on the port's `IO_PORT` line of the CST turns
  it off. A serialiser's or deserialiser's `LSREN` of "FALSE" now turns its reset off, and the 16-bit ones' reset works.
