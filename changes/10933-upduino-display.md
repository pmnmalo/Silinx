In short:

- **The examples on the UPduino v3:** all but vga run on it, with their four-digit display on its headers.

In detail:

- **The UPduino v3's display (part of #10933):** `seg` on J2's pins 19 to 24 and J3's 6, `an` on J3's 9 to 12, active low: the header pins its LEDs, switches and
  buttons leave. The examples with a display build, and New Project's bench has the four digits. The display's decimal point has no pin, and is warned. The
  pins by the maker's constraints file and board drawing, not tried on a board. A project made before keeps its constraints and its bench.
