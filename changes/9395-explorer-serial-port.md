In short:

- **A real Explorer 16/32's serial terminal** opens the board's USB-UART, not its programmer's port.

In detail:

- **The Explorer 16/32's serial port (#9395):** the board is two USB devices, its PKOB4 programmer and its MCP2221A USB-UART:
  the local server's `serial_terminal` takes the second one's port, refused and said when none is connected, or when several,
  or two boards of the bench, leave it unknown. In the browser, **Real Board…** offers that port alone, not every Microchip
  device's.
- **A Blue Pill's Real Board…** offers every serial port, as an FPGA board's: only its ST-Link, which has none, was offered.
