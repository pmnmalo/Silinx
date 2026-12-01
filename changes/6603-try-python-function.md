In short:

- **Try it a MicroPython function:** in a Pico's or an ESP32's .py, Try it calls one of the file's functions with the
  arguments typed as in Python and says its result or its exception, what it printed, the global variables and the pins
  it changed, and its time.

In detail:

- **Try it a MicroPython function (#6603, #6541's phase 3c):** core/try-python.js: a file's top-level functions, their
  arguments as Python's, a program of the file's top level without its loops, its main and its own functions' bare calls,
  then the call between two markers with their times; run on its node alone as Simulate runs it (an ESP32's MicroPython, a
  Pico's rp2040js: in the page's System worker, or the local server), its pins recorded: its result (repr) or exception,
  what it printed, the globals and the pins it changed, its time in µs; one that does not return stopped after 50 ms of
  the node's time. The code editor's Try it of a .py (web/js/try-routine-ui.js); the MCP's try_routine with a .py, its
  arguments (numbers or Python's texts) and max_ms. Portuguese; docs (Systems, the user's guide). Tests: try-python (the
  functions, the arguments, the program, an ESP32's and a Pico's runs, an exception, one not returning, refusals, the
  MCP), UI try-python (the panel, a call in the page's worker, an exception, a wrong count, Portuguese).
