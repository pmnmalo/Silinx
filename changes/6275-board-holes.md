In short:

- **The Arduino Uno and the Raspberry Pi Pico are drawn with their mounting holes, the Uno with its own outline**, in the
  System Emulator and on a circuit's bench.

In detail:

- **The Uno's and the Pico's mounting holes (#6275, #5636):** web/js/emulator-arduino.js draws the Uno's outline (KiCad's
  Arduino_UNO_R3 footprint's: its right edge out 2.54 mm, its corners cut at 45°) and its four 3.2 mm holes where
  Arduino's reference drawing has them; web/js/emulator-pico.js the Pico's (and the Pico W's, Pico 2's, Pico 2 W's) four
  2.1 mm holes, 47 × 11.4 mm apart (Raspberry Pi's datasheet drawing). One `mountingHoles` in web/js/emulator-pcb.js,
  the FPGA boards' `holes4` on it. The Explorer 16/32's are not drawn yet (#6275 stays open for them: their
  places need its board drawing's dimensions). Test: UI circuit-board-look (each hole inside its board's outline and off its pins).
