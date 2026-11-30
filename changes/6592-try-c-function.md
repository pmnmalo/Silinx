In short:

- **Try it a C function:** in an Arduino's sketch, Try it calls one of the file's functions with the arguments typed and
  says its result, the global variables and the pins it changed, and its cycles.

In detail:

- **Try it a C function of an Arduino's sketch (#6592, #6576, #6541's phase 3b):** core/try-c.js: a file's functions of
  scalar parameters and result, the arguments typed, a caller generated in place of the sketch's setup() and loop(); the
  sketch built by Silinx's avr-gcc with it (core/try-c-build.js: theirs renamed by objcopy; in the page's avr-gcc worker,
  or the local server's), the function called after the core's init() on the emulated ATmega328P, from its entry to its
  return: its result (avr-gcc's registers), the globals it changed (the ELF's symbols), the pins, its cycles. The code
  editor's Try it of a sketch's .ino, .c or .cpp (web/js/try-routine-ui.js); the MCP's try_routine with a C file and its
  arguments (a trusted project's). Portuguese; docs (Systems).
