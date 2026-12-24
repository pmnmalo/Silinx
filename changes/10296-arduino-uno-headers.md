In short:

- **Arduino Uno:** its headers are drawn where they are on the real board; D0 and A5 no longer hang over its edge.

In detail:

- **The Arduino Uno's headers 0.1 inch to the left on its drawing (#10296):** SCL to D8 are where Arduino's pinout drawing has
  them; D7 to D0 and the power and analog headers are 0.04 inch to the right, as every pin is on the 0.1 inch grid. A
  bench's Uno keeps its pins where they were, so nothing wired moves; its board is drawn 0.1 inch further right under them.
