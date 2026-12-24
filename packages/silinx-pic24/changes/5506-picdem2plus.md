In short:

- **The PICDEM 2 Plus:** `silinx-pic24/pic16`'s `Picdem2Plus` puts Microchip's board around the PIC16F877A: its LEDs, its
  buttons, its potentiometer, its LCD and Timer1's crystal.

In detail:

- **The PICDEM 2 Plus (#5506):** the older board (©2002), from its user's guide (DS51275B): the LEDs on RB0 to RB3, S2 and S3 with their pull-ups,
  S1's reset, the 16x2 LCD on RD0 to RD3 with E, R/W and RS on RA1 to RA3. The newer board's LCD (RD4 to RD6, its power
  by RD7) is `PICDEM_2_PLUS.newerLcd`. Said once each: the LCD written while busy, or with its power off.
- **Timer1's crystal (#5506):** `timer1.crystal(hz)`, counted while T1OSCEN is set, asleep too.
- **A pull-up's 1 (#5506):** `Pic16Node`'s option `pulls` has it among the outputs, and `ports.pulled(pin)` tells it from
  a driven 1; `ports.pullUp(pins)` gives a board's, `ports.holdLow(pin, on)` an open drain of it.
- **Its potentiometer and its I²C lines (#5506):** `setPotentiometer(share)`, 0 to 1, on RA0; RC3 and RC4 pulled up.
