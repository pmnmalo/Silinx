In short:

- **The Tang Nano 4K's LED and the Tang Nano 1K's RGB LED:** I/O Pin Planning lists them under LEDs, and the bench draws them lit
  by what the design drives on their pins. Before, these pins were listed only as a display's.
- **gates on the Tang Nano 4K:** in a new project its first output lights the board's own LED. Projects already made keep their
  pins.

In detail:

- **The Tang Nano 4K's LED (#10299):** `led_board`, pin 10, active high (the maker's schematic: the pin on its anode). An example's
  `led<0>` is on it where the design has no display's point, whose pin it is: gates only, the other
  examples' constraints the same, byte for byte; on the Tang Nano 4K + VGA every example's. No board but these two and their
  + VGA boards changes.
- **The Tang Nano 1K's RGB LED (#10299):** `rgb_n`, pins 9, 11 and 10, active low; the display's AN0 to AN2 on the same pins, as
  before. On the Tang Nano 1K + VGA, which has no other LEDs, an example's `led<0..2>` is on it: blinky's light moves
  on its three, and gates' drawing has its LEDs' inverter there.
- **On the bench and in the MCP's `try_it` (#10299):** each lights by its pin's level, whatever the port is called, a display's
  digits and points as before.
