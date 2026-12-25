In short:

- **A register map for a board in Python:** the map's **Header** button writes a Python module, `<name>.py`, when the bench's
  microcontroller runs MicroPython or CircuitPython, with the C header's names. Its first lines show how to use it on that board.

In detail:

- **A register map's Python module (#10769):** the `.py` in place of the `.h`, from the same map, by the Header button and the MCP's
  `related_view` `header`: the addresses, a read and a write for each register, over SPI or I²C, through MicroPython's `machine`,
  CircuitPython's `busio` or a micro:bit's `microbit`. A map whose name a Python program cannot import is refused, with the
  reason. A map on AXI4-Lite keeps its C header. The file written, a `.h` too, is in the Design pane at once.
