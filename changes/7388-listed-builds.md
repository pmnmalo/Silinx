In short:
- A drawn module a microcontroller lists in its Modules is made for it in more of its builds: a PIC24's, the MicroPython boards' (ESP32, Pico, micro:bit) and the browser edition's Arduino build.

In detail:
- The drawn modules a microcontroller lists (its bench part's Modules, #7193) are made in more of its builds (#7388): a PIC24's C, compiled by XC16 with its program (its build folder's src/, its build record taking the drawings); the browser edition's Arduino build in the page, as the local server's; a MicroPython board's (an ESP32's, a Pico's, a micro:bit's) in MicroPython, whatever the project's language: checked and measured by its Build, in a micro:bit's .hex, among its files on the emulator's file system (Emulate, the MCP's simulate). An STM32's and a CircuitPython node's build say a drawing's code for them is not made yet, in place of leaving it out.
