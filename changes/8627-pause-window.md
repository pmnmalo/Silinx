In short:

- **Pause on a Pico:** Try it's Pause (and the MCP's `pause`) stops a MicroPython program that waits between its lines
  (`time.sleep_ms`), which it sometimes left running with no stop said.

In detail:

- **Pause's window, 100 ms (#8627):** Pause runs the bench on until its processor stops before its next line or
  instruction, 100 ms of its time at most (it was 1 ms, shorter than a Pico's `time.sleep_ms(1)` and its lines); the
  run ends at the stop. One window for Try it and the MCP's simulate and try_it (`core/bench-debug.js`'s `PAUSE_PS`). The UI test
  waits for the run's own time past MicroPython's start rather than 3 s of real time.
