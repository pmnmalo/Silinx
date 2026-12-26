In detail:

- **Eight LEDs on the OrangeCrab + VGA (part of #10934):** `led<3..7>`, active low, on the Feather header's 1, 6, 5, SCL and SDA, which
  nothing else of the board has, after its RGB LED's three. New Project's bench has the five LEDs, and blinky's light goes over the
  eight. The pins by the maker's schematic and pinout, not tried on a board. A project made before keeps its constraints and its bench.
