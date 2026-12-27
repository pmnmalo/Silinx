In short:

- **The logic analyzer waits again for a capture still armed**: when its trigger has not come in time, running Analyze Design Using the
  Logic Analyzer again asks whether to wait for that capture or to arm a new one.

In detail:

- **A capture whose trigger has not come (#11360):** the interface's message named the MCP's `arm: false`, which the interface has
  not, and the next run lost the capture still armed. It now asks, Wait Again or Arm a New Capture; the MCP's `capture` keeps its own
  words. Waiting on a board programmed since says that no capture is armed there.
