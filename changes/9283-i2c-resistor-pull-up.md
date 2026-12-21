In short:

- **I²C parts in a circuit:** a resistor from SCL or SDA to the supply's + counts as its pull-up in Check Circuit.

In detail:

- **Check Circuit: a resistor to the supply's + pulls an I²C line up (#9283):** "has no pull-up" is no longer said of a
  graphic OLED's or an LM75's SCL or SDA that reaches the supply's + (or a Pull-up part) through a resistor or a chain
  of them, as an open collector's output (#9274); with no such path it is, as before.
