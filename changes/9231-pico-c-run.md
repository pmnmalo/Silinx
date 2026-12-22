In short:

- A Raspberry Pi Pico's program in C runs on the bench: Try it and Simulate build its firmware first and run it, alone
  or with other devices, its `printf` read by a terminal cabled to its UART0.

In detail:

- **C on the Raspberry Pi Pico, its run on the bench (#9231, phase 3):** a Pico's or a Pico W's node in C is rp2040js
  with its Build's `.hex` in the flash, run from boot2 at the clocks the program sets (`core/bench-sim-rp2040-c.js`);
  only the bootrom is read, no MicroPython firmware. Its UARTs' TX FIFOs fill, so a program that waits for room or for
  the last bit takes the board's time, and a byte written with one full is lost, with a warning. It has no USB serial
  port, so no console of its own. A Pico W's MQTT link is refused in C, which has no Wi-Fi yet. Its breakpoints, its
  variables in the waves and one function's Try it are a next step: the editor of its C has no Try it button, and the
  MCP's `try_it` says to run the program.
- **A Pico whose node says no language (#9231)** is read as MicroPython, its board's first language, not as C.
