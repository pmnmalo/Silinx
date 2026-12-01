In short:

- **Debug an ESP32's MicroPython:** breakpoints on the lines of an ESP32's .py, and the debugger's steps, call stack and
  global variables by its Python lines in Simulate.

In detail:

- **The debugger for an ESP32's MicroPython (#6619, #6541's phase 4c):** its trace asks its engine at each line of the
  program whether it stops (a breakpoint, Step Into, Step Over, Step Out by its frames' depth, Run to Cursor, Pause); its
  stop sends its frames and its globals and waits (the Worker's or JSPI's), its time stopped with it. The ESP32 node a
  debugger's like the processors' (the scheduler asks each engine debuggable() and debugging()); the view's Variables
  panel; the editor's gutter on an ESP32's .py; the MCP's simulate steps through it (`stopped`'s `vars`). Portuguese;
  docs. Tests: system-debug-py (the steps, the call stack, the globals, Pause, the LED's edges unchanged, the MCP), UI
  processor-debugger's ESP32.
