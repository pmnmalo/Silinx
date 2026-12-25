In short:

- **The Arduino Leonardo's examples:** they run on the bench as the Uno's. Their display stayed dark, and BTN0 gave a short circuit warning.

In detail:

- **A header's SCL and SDA are the board's own I²C's pins (#10917):** on a Leonardo and a Mega 2560 they were simulated as the Uno's A5 and
  A4. A Leonardo's A4, the examples' display's D7, was so joined to its D2, BTN0's; a Mega 2560's A4 and A5 to its D20 and D21.
