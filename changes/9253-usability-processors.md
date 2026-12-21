In detail:

- **Usability: the processor boards (#9253, area B):** a new session, `test/usability/mcu-boards.test.js`, opens each
  family's blinky example once (Arduino Uno, Raspberry Pi Pico, ESP32 DevKitC, BBC micro:bit v2, Nucleo-F401RE,
  MSP-EXP430G2ET, Explorer 16/32 with its PIC24), changes its program's LCD title, builds it and tries it on its bench.
  - Build's lines are checked exactly (its compiler, its firmware, its memory), and its firmware added to the project's
    files.
  - On Try it, the shield's LCD and LEDs are read once the program has counted a few steps and compared with the
    program's own model (`test/usability/lib/mcu-actions.js`): SW2 pauses the knight at the LCD's count, SW1 the binary
    counter, SW3 inverted, SW0 the reset; the micro:bit, which has no LCD, its count from the binary counter. The PIC24
    is read on its board's own LCD and LEDs, paused by Try it's ⏸ Pause, S3 for the binary counter.
  - Every step checks the project's state, the Errors and Warnings tabs and the console's lines, in English and in
    Portuguese; the warning that the emulation is slowed down to keep up, this computer's speed, is left out.
