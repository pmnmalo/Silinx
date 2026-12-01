In short:

- **The DE10-Lite, the DE0-CV and the DE0-Nano drawn:** the Board Emulator draws Terasic's DE10-Lite, DE0-CV and
  DE0-Nano as the real boards, and the Circuit editor's Boards have them, their GPIO headers' pins (and the DE10-Lite's
  Arduino header's): a System project on one of them now goes onto a bench.

In detail:

- **The DE10-Lite, the DE0-CV and the DE0-Nano drawn, and their bench parts (#6755, part of #6590):** the Board
  Emulator's drawings of the `de10-lite`, `de0-cv` and `de0-nano` boards (`web/js/emulator-de10-lite.js`,
  `emulator-de0-cv.js`, `emulator-de0-nano.js`, their helpers `emulator-terasic.js`), after Terasic's user manuals and
  their photos: the DE10-Lite 97.5 x 80 mm, its 2 x 20 GPIO header JP1, its Arduino Uno R3 header, the USB-Blaster port,
  the VGA connector, HEX5..HEX0, LEDR9..LEDR0 over SW9..SW0, KEY0 and KEY1; the DE0-CV about 121 x 94 mm, its connectors
  along its top edge, its red power button (the emulator's power switch), GPIO 0 and GPIO 1 upright on its right,
  HEX5..HEX0, LEDR9..LEDR0 over SW9..SW0, KEY3..KEY0 and KEY4 (FPGA_RESET, drawn); the DE0-Nano 75.2 x 49 mm, JP1 and JP2
  along its top and bottom edges, the 2 x 13 JP3 on its right edge, LED7..LED0, KEY1, KEY0 and the DIP switch SW[3..0];
  each with its silkscreen's names, in place of its rows of parts. Their HEX displays are drawn, not emulated (each a port
  of its own). The Circuit editor's Boards have the three (their drawings loaded when first drawn): each 2 x 20 header's
  pins JP1_1…JP1_40 (the DE0-CV's and the DE0-Nano's JP2_1…JP2_40 too), each its FPGA pin from the manual's tables, 5V at
  11, GND at 12 and 30, 3V3 at 29; the DE10-Lite's Arduino header's D0…D13, SCL, SDA and RESET with its supplies; the
  DE0-Nano's JP3_1…JP3_26 (its analog inputs drawn, not pins); their Part info in Portuguese too. Placed on a System's
  bench, each is an FPGA node of its board; an old System project on one of them now moves onto a bench.
