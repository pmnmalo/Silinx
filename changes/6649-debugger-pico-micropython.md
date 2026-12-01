In short:

- **Debug a Pico's MicroPython:** breakpoints on the lines of a Raspberry Pi Pico's .py, and the debugger's steps, call
  stack and global variables by its Python lines, in Simulate and with Emulate's Pause, as an ESP32's.

In detail:

- **The debugger for a Pico's MicroPython (#6649, #6541's phase 4):** MicroPython's rp2 firmware has no `sys.settrace`,
  so a debugged program runs with a hook on each of its lines, on the line itself (its lines' numbers and tracebacks the
  same; none on `def`, `else`, `try`, `global`, `while True:`…, a breakpoint there the next line's):
  `core/micropython-debug.js`. The hook keeps the call stack by `micropython.stack_use()`, stops as the ESP32's trace
  does (a breakpoint, Step Into, Step Over, Step Out, Run to Cursor, Pause) and writes its frames and globals into a
  buffer of its RAM, waiting on a flag there; the RP2040 node reads the flag after each instruction and writes Pause and
  the steps into it, and runs a hook with its clock still, so a stop costs no time (the same edges however often it
  stops). A run is hooked only when debugged (a breakpoint in its program, Emulate's run, the MCP's `pause` or `debug`),
  so a plain run keeps its times. The editor's gutter on a Pico's .py; the views' Variables panel; Emulate's Pause; the
  MCP's `simulate`. CircuitPython's breakpoints are said not stopped at (#6722). Portuguese; docs. Tests:
  system-debug-pico (the hooks, the steps, the call stack, the globals, Pause, the edges, a traceback's line, the MCP), UI
  pico-debugger (Simulate Node's steps, Emulate's Pause).
