In short:

- **An assistant can ask a board for its pins:** `list_devices` with `board` gives its clocks, its connectors and each pin's level,
  whether it takes 5 V and what it can do.

In detail:

- **`list_devices` describes one board (#5496):** `board` (with an FPGA board's `variant`, or the chip `mcu` in a socket) gives
  that board alone, read from its one description, each source named; what is not known is said so.
