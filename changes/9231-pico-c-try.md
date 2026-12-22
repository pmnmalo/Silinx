In short:

- Try it calls one C function of a Raspberry Pi Pico's program, from its editor: its result, the variables and the pins
  it changed, its cycles.

In detail:

- **C on the Raspberry Pi Pico, Try it of one function (#9231, phase 3):** the editor of a Pico's or a Pico W's `.c` has
  **Try it**, as an STM32's: the program is built by clang with a caller in place of its `main()`, nothing written in the
  project, and the function runs on the bench's RP2040 (`core/try-c-rp2040.js`). The MCP's `try_it` does the same with the
  file, its `routine` and `arguments`. A routine of its assembly is not tried alone yet.
