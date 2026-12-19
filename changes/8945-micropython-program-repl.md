In short:

- Program now writes a MicroPython program on a Raspberry Pi Pico, Pico 2 or ESP32 board, over its raw REPL: from the
  local server, or from the browser over Web Serial.

In detail:

- **Program Node of a MicroPython device (#8945):** a Pico's, a Pico 2's or an ESP32's program (its top, else its folder's
  main.py) is written as main.py, with its folder's other .py files at their places, over the board's raw REPL, as
  mpremote's `cp` does it, with no tool of the user's (`core/raw-repl.js`): its program interrupted, the raw REPL entered,
  each file written in chunks and read back to compare, its folders made, then the board soft-reset to run its main.py.
  The local server opens the board's serial port by arduino-cli's monitor, as its serial terminal does
  (`server/repl-program.js`); the browser by Web Serial (`web/js/bench-repl-program.js`), in the browser edition and when
  the local server does not see the board. The boards are matched by their USB ids (MicroPython's on the RP2040 and the
  RP2350; the ESP32 DevKits' CP210x, CH340 and CH9102, and the S3's and C3's own USB). Program All and the MCP's
  `program_board` with `device` do the same. A board that does not answer as MicroPython, a file read back different
  and Python's errors (a full flash) are said; the Program row is no longer disabled. Tested against a simulated
  MicroPython board (`core/raw-repl-sim.js`), through arduino-cli's test stand-in and a fake Web Serial port.
