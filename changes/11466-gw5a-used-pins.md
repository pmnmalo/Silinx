In short:

- Sipeed Tang Primer 25K: a pin has the drive, the open drain and the pull its constraint asks for, and nothing else.

In detail:

- **The used pins of the Tang Primer 25K (#11466):** each also had the fuses of an unused pin, as in Apicula 0.32. An output asked for
  12 or 16 mA had the fuses of 8 mA; an input asked for a pull-up had a pull-down on E1 and no pull on B2 and C2. Every design's `.fs`
  on this board changes; with those fuses put back it is Apicula 0.32's, byte for byte. A drive the chip has not at the
  pin's standard (24 mA at LVCMOS33) is refused with those it has: it had no fuses of its own. Test: gowin-gw5a-pins, the fuses read
  back from the `.fs`.
