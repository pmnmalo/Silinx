In short:

- **The Pano Logic G2, to design and simulate for:** a board of Silinx now, with its two Spartan-6 parts (revisions A and B's XC6SLX150,
  revision C's XC6SLX100). The Silinx toolchain does not build for them yet.

In detail:

- **The Pano Logic G2, the XC6SLX100 and the XC6SLX150 (part of #12105, #12100):** the two parts with their resources (DS160, DS162) and
  every package's pins (Xilinx's package files); no WebPACK edition of ISE takes them, the ISE 14.7 for Windows 10 does. The board, a
  variant for each part, with the pins of its clock, button, LEDs, DVI, micro-HDMI, Ethernet, USB, audio, SPI flash and DDR2 memories, by
  the reverse engineering of cyrozap and Tom Verbeure (panologic-g2) and LiteX's description. Its clock is 25 MHz while the Ethernet PHY
  is in reset, 125 MHz out of it. ISE builds a blink on the board and the
  12 FPGA examples on the chip alone, for both parts, with their exact warnings known. No design has run on a real board. Not confirmed: revision C's speed grade (-2 here), revision A's pins. The bench shows
  its chip alone, until there are photographs to draw it from. The Silinx toolchain refuses both parts, naming the ones it has.
