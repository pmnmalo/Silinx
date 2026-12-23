In detail:

- **Change… of an FPGA in a project with several devices writes its top's clock and levels for the new board (#9804):**
  `CLK_HZ`, `BTN_LOW`, `SW_LOW`, `LED_LOW` and `AN_LOW`, as a single device's, and gates-fpga's inverter (#9753), said in
  the console; before, a design kept the old board's clock, its serial port at another rate. The MCP's `change_device` the
  same, with a warning for a value the user wrote that is overwritten or kept; that line in Portuguese too. Tests: mcp-device-change, device-change-apply, board-generics.
