In short:

- **A MicroPython program's globals in Simulate's waves:** on an ESP32, a Pico, a Pico 2 and a micro:bit, the globals
  a program changes are waves beside its pins, each change at the end of the line that made it.

In detail:

- **Simulate MicroPython: its globals in the waves (#7070, a follow-up of #6549):** the variables found in a program's
  source (core/micropython-vars.js pyVariables: a name assigned more than once in the module's lines, changed in place,
  a `for`'s, declared `global`; a constant not one; at most 32), recorded at each change under the node's `vars` scope,
  a True / False flag 1 bit, an int 32 bits (two's complement), another value unknown; a variable never an int left
  out (core/system-waves.js). An ESP32's, a Pico 2's and a micro:bit's engine reads them after each line
  (core/esp32-python.js _watch, core/esp32-engine.js's `var` event), its time unchanged; a Pico's program is hooked for
  them as Emulate's is (core/micropython-debug.js: its hooks write the changes, its node reads them as a hook ends, its
  clock still meanwhile), so it starts a little later, as in Emulate. The MCP's simulate's VCD has them. Docs (Systems).
