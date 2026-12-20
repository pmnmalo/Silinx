In short:

- **Coverage:** a simulation's coverage summary comes in the console after the run's own lines, every time, not
  anywhere among them.

In detail:

- **The coverage summary's place in the console (#9181):** the first run's summary (and, the Coverage report open,
  its summary and warnings after each run) is written in the SSim window's console at the run's end, as the
  application's line, which the console copies in order; it was written to the console directly, while SSim's lines
  came in a moment later, so it landed before SSim's banner in one run, after its `run 1 us` in another. The
  usability tests of the keyboard (gates) and of the phone (uart) expect it, after the run's lines.
