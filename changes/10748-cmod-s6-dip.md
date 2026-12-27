In short:

- **Digilent Cmod S6:** its 46 DIP pins are there, in I/O Pin Planning and on the bench, where the board sits across a
  breadboard's channel and its pins are wired. The FPGA examples use them for the parts the board has not: LEDs, buttons,
  switches, a display, a serial port and a VGA connector.

In detail:

- **The Cmod S6's DIP pins (#10748),** from Digilent's schematic 500-282: `pio`, a resource of the board's headers, `pio<0>` pin 1 to
  `pio<22>` pin 23 and `pio<23>` pin 26 to `pio<45>` pin 48, and the pins PIO1…PIO48 of its part on the bench. Pin 24 is VU, the input
  of a 5 to 15 V supply: it powers no breadboard. Pin 25 is GND. The board is drawn half a step of the grid from where it was, so that its
  pins are in a breadboard's holes; the wires of a circuit saved before stay on its clock, LEDs and buttons.
- **The examples on the Cmod S6 (#10748):** every port has a pin, on the DIP where the board has no such part. vga-fpga's pixels' clock,
  25.143 MHz, is made from the board's 8 MHz by the FPGA's DCM. No ISE build of them has been run.
