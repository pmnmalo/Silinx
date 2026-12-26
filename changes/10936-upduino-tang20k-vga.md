In short:

- **Two new boards, the tinyVision.ai UPduino v3 + VGA and the Sipeed Tang Nano 20K + VGA:** vga-fpga builds for them and shows its picture on the bench.

In detail:

- **The UPduino v3 + VGA (Fixes #10936):** the VGA connector on J2's 19 to 24 and J3's 9 to 12, where the display was; the pixels' clock by the iCE40's
  PLL, 25.125 MHz. Its LEDs, switches, buttons and serial port are as before; it has no display.
- **The Tang Nano 20K + VGA (Fixes #10936):** the VGA connector on J6's 1 to 5 and 8 to 10 and J5's 5 and 6. Its LEDs are the board's own six, then LD6 and
  LD7 on J5; it has no display. The LCD connector, the HDMI and the memory card's slot stay empty with it. Neither was tried on a board. Tests: vga-boards.
