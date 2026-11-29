In short:

- **An Arduino with its shield keeps its USB serial terminal:** a Board project's Arduino Uno or Nano with a shield has
  its Serial's terminal in the System Emulator and in the MCP's `simulate`, as the board alone has.

In detail:

- **A processor board's USB serial terminal with its shield (#6172):** core/system-usb-serial.js usbSerialPlan gives the
  board its terminal (`uno.usb`, `pic.usb`) when it is alone in its System or with its shield (core/processor-shield.js
  withShield), unless the shield's wires take its UART's pins (D0, D1); a System with other nodes still none. Unit, MCP
  (`simulate`'s `type`) and UI tests.
