In short:

- **Arduino Uno R4 Minima:** a new processor board, its programs in C on its RA4M1's registers, built in the browser
  and on the local server with nothing to install, run on the bench with its LEDs and its pins at 5 V, with six examples
  (blinky-unor4 … uart-unor4). Its PWM, analog inputs, SPI, I²C and USB are not simulated yet, nor is it programmed.

In detail:

- **The Arduino Uno R4 Minima on the bench (#10124):** its row (`core/boards-mcu.js`), a kind of its own (`ra4m1`) under New
  Project's Arduino, its Build by clang-arm, its memory report after the bootloader's 16 KB, its starter, Try it of a C function or an
  assembly routine, its debugger, and grading. Its drawing has its parts where Arduino's full pinout has them, its LEDs L, TX and RX live.
- **An example on another Arduino (#10124):** an Uno's example on the Uno R4, or the Uno R4's on the Uno, is refused with the
  name of the board's own example.
- **Change… on a processor board (#10124):** a program in C is kept only on a board of the same architecture: an Uno is not changed
  for an Uno R4, nor the other way.
- **A board Silinx does not program yet (#10124):** Program says so and names its firmware (the Uno R4's, the ESP32-C3's C),
  instead of "nothing to program".
- **The Uno R4 Minima's pins and levels (#10124):** what each header pin can do (`core/board-functions.js`), from the RA4M1's
  data sheet, with its ADC, PWM, SPI and I²C marked as not run yet; its inputs need 4 V to read a 1, so Check Bench warns of a
  3.3 V board's output on any of them.
