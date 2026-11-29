In short:

- **A Pico's pull-up in a circuit:** a Raspberry Pi Pico's input with its pull-up (or pull-down) is a weak level in a
  circuit, as on the board: a button from the pin to GND reads 0 when pressed, with no short circuit said.

In detail:

- **The RP2040's pulls weak in a circuit (#6072):** a Pico's input with its pull-up or its pull-down on (the program's,
  or the reset's pull-down before MicroPython runs), about 50 kΩ on the RP2040, drives a System's circuit node or a
  Board project's shield weakly, as an AVR's and a PIC24's do: a button or a switch on the pin wins.
