In short:

- **UPduino v3:** its header J3 has GND on pin 7 and the 12 MHz output on pin 8, as on the board; they were the other way round. A
  circuit saved before keeps its GND wires.

In detail:

- **The UPduino v3's J3 pins 7 and 8 (#10722):** GND and the oscillator's 12 MHz output were exchanged, as the first boards'
  silkscreen has them: a breadboard wired by Silinx had its ground on the oscillator's output. They are now as the maker's
  documentation, its errata and its board files v3.0 and v3.01 have them, on the drawing, in Part info and in the circuit. A circuit saved before has
  the wires on that GND, and in its column of the breadboard, moved one column with it; where another part has a pin in either
  column, or a wire ends in the new one, those in the column stay, and that GND is to be wired again.
