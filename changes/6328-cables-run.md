In short:

- A System runs its bench's communication cables: two boards joined by a UART cable talk through it in Try it, Simulate,
  Emulate and the MCP's `simulate`, their bytes decoded as a link's.

In detail:

- **A bench's cables in the run (#6328's second step, the assembly model's phase 3):** core/system-run.js's
  systemInputs takes each bench's cables as the System's links (`withCableLinks`, core/circuit-cables.js), and gives the
  System it runs (`inputs.system`) to systemFromInputs, the page's and the worker's run, the System Emulator's boards and
  the MCP's `simulate`; a cable refused is left out (the check says why). Tests: system-cables-run (two Unos joined by a
  cable alone, their traffic the same as with the link stored), mcp-bench-cables (simulate), the UI test
  system-cables-sim (Try it's link inspector, both interfaces).
