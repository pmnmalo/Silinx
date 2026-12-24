In short:

- **The least period:** the Spartan-3E's `timing.txt` ends with the least period each clock could have with its placement and with
  its packed logic; `periodBounds` gives them.

In detail:

- **`periodBounds(design, device, sta)` (#10235):** two proved bounds of each clock's period by the timing's own delays, in the
  timing report and in the flow's report (`timing.clocks[].leastNs`).
