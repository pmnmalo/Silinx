In short:

- **Assertions in a stimulus file:** its `expect` list says what a Simulate run must show at given times (a pin's
  level on the board, the text a terminal has received); each is checked as the run reaches it, a line in the console
  when it holds, an error saying what it was when it does not.

In detail:

- **Simulate a processor, 2b: the stimulus file's assertions (#6555, #6549, #6541's phase 2):** `expect: [{ node, pin,
  value, at_ns } | { terminal, text, at_ns }]` (core/system-expect.js), steps of the run as its controls and typed text
  are (core/system-stimulus.js runSteps), checked after those of their time: a pin's level on the board (0, 1 or 'z':
  what its node drives, else what reaches it), or a terminal's text received by then. As expected, a line of the console
  (Simulate Node, Simulate System) and of the MCP's simulate; not, an ERROR with what it was; in the order they were
  checked (core/system-run.js systemReport's asserts); the MCP's simulate gives assertions: { passed, failed }. One
  naming no node, pin or terminal is refused; one after the run's end is not checked (the MCP's simulate warns). A new
  stimulus file has an empty expect list. Portuguese lines; docs (Systems).
