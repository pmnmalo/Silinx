In short:

- The MCP's `check_syntax` checks a processor board's program (an Arduino's sketch, a Pico's or an ESP32's `main.py`, a
  PIC24's, an STM32's or an MSP430's C) when nothing is named, instead of asking for a top module.

In detail:

- **The MCP's check_syntax with nothing named on a processor board's project (#8605):** it answered `the project 'p' has
  no top module: give top`, `top` being a module to elaborate. A single processor board's project is now checked as its
  program: each source of the board's folder (its build folder and its headers left out) as its editor's Check Syntax
  checks it, the same lines and messages as `check_syntax` `file` (`core/device-check.js`). A bench of chips alone is
  refused naming `check_drawing` on `bench.circ.json` (Check Circuit), and a bench of several devices naming `top`,
  `file` and `check_drawing` (Check Bench).
