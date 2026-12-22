In short:

- **Grading every processor board's program:** an exercise can grade a program for any processor board: PIC24, STM32,
  MSP430, Raspberry Pi Pico, ESP32 and micro:bit as well as the Arduinos, in C or in MicroPython, on its pins and its
  serial port.

In detail:

- **Every processor board's program graded (#7894):** `program.board` takes any processor board and `allow.languages` its
  board's languages, `micropython` among them. Each program is built by its board's compiler, or checked by MicroPython's,
  and run on its emulator; a MicroPython program's texts are its console's, and an exception that stops it is a Runtime Error.
  A drawing's code is made again from the drawing, so a change by hand in it does not count. A Pico's program in C has no
  USB serial port, so its tests read its pins alone. CircuitPython is not graded.
- **The grading process (#7894)** is given its board's compiler and firmware alone, and may start a Worker only for an
  ESP32's or a micro:bit's MicroPython.
