In short:

- A Raspberry Pi Pico's program can be C (its Properties' Base language, or Device Languages' default for MicroPython boards):
  Implement's Build makes its firmware with clang in WebAssembly, on the local server and in the browser alike.

In detail:

- **C on the Raspberry Pi Pico, its build (#9231):** a Pico's or a Pico W's node takes `lang: 'c'`, its firmware the
  `.hex` its Build makes. Silinx gives the files the Pico SDK's runtime would: boot2 with its CRC, the vector table,
  the startup, `SystemInit` (125 MHz from the crystal), the linker script, and `pico.h` with the SDK's names for the
  GPIOs, the timer, the UARTs and `printf`. Its ELF is checked and its `.uf2` made in memory, for its
  programming: the project gets the `.hex` alone. New Project's C starter blinks the LED
  and prints a hello. `test/rp2040-compile.test.js` builds it and runs it on rp2040js (its UART's text, its LED's
  timing); `test/pico-c-bench.test.js` covers its plan, check, memory and language switch. Its run on the bench and its
  programming are the next phases, refused for now with their reason.
