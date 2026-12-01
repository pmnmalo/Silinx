In short:

- **Debug a Pico's CircuitPython:** breakpoints on the lines of a CircuitPython Pico's code.py, and the debugger's
  steps, call stack and global variables, as a MicroPython Pico's.

In detail:

- **The debugger for a Pico's CircuitPython (#6722, after #6649's MicroPython):** its code.py runs with the same line
  hooks and a first line of its own that imports the hook's module from its drive (`_silinx_debug.py`) and gives it the
  program's globals; its tracebacks' line numbers are its source's. CircuitPython has neither `uctypes` nor
  `micropython.stack_use()`: the hook prints its bytearray's `id()` and the RP2040 node reads the data's pointer from
  the object, and as each hook begins the node writes the stack's use (from the core's SP) into the buffer as the hook's
  depth. Simulate's and Emulate's steps, Pause, the Variables panel, the MCP's `simulate`. Docs. Tests:
  system-debug-circuitpython (the module, the address, the depth, the steps, Pause, the edges, a traceback's line, the
  MCP), UI pico-debugger's CircuitPython.
