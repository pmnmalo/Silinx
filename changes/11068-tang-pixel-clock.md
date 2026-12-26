In short:

- **vga-fpga gives a 60 Hz picture on the Tang Nano 9K, 20K and 1K, the Tang Primer 20K and the OrangeCrab with their VGA:** it was
  7 % too fast on the Tang boards and 5 % too slow on the OrangeCrab; the FPGA's PLL makes the pixels' clock now.
- **The Board Emulator runs the PLLs of the ECP5 and the Gowin (EHXPLLL, rPLL) at full speed.**

In detail:

- **The pixels' clock of the Tang boards and the OrangeCrab (#11068):** 25.2 MHz from the board's 27 or 48 MHz by an rPLL or an EHXPLLL, in the project's
  `vga_clock.vhd`, as on the boards of a slower clock (#10609). A project already made keeps its picture until its board is set
  again (Design Properties). The Tang Nano 4K + VGA keeps its 27 MHz: its PLL, the PLLVR, is not in Silinx's gowin_pack. Not tried on a
  board. Tests: example-clock, examples-pixel-clock, examples-ecp5.
- **The compiled engine (#11068)** has models of EHXPLLL and rPLL (`core/compiled-prims-pll.js`); a PLL's or a DCM's output whose phase and duty
  cycle hid its period's fraction was refused ("the DCMs' clocks repeat only every … cycles") and runs now. Tests: compiled-pll-ecp5-gowin.
