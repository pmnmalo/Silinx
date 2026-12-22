In short:

- **Build All builds a micro:bit:** its `.hex` is made of its program and MicroPython's firmware, as its own Build makes
  it, instead of failing for want of an Arduino sketch.

In detail:

- **Build All on a micro:bit (#9397):** `server/bench-build-all.js` took a micro:bit for an Arduino ("no sketch in its
  folder"), though the plan said its `.hex` was to be built; it now goes through its own Build's `pythonOne`
  (`server/avr-compile.js`), the MCP's `run_process` build the same. Test: `test/mcp-microbit-hex.test.js`.
