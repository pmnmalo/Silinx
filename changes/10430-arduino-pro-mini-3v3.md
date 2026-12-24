In short:

- **Arduino Pro Mini 3.3 V:** a new board (3.3 V, 8 MHz), apart from the Pro Mini at 5 V: its sketches built for its clock, simulated and
  tried on the bench at its own speed and voltage.

In detail:

- **The Arduino Pro Mini at 3.3 V and 8 MHz (#10430):** the Pro Mini's pins and drawing, its VCC and its pins at 3.3 V, its ATmega328P at
  8 MHz. The Arduino core is compiled for 8 MHz on its first build, from the sources @silinx/avr-gcc 0.3.0 has, the same `.hex` as
  arduino-cli's with no link-time optimization. The guide says what a program built for the other Pro Mini does on it. Not tried on a real board.
