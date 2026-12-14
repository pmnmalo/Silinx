In short:

- **Identify a Basys2 or Nexys2 in the browser:** its board's own serial number (the one Digilent's tools show) is read
  from its Adept chip, so its row can be chosen, Show Sign signals it and This One stores it; before, it was listed with no
  serial number and nothing in its row did anything.

In detail:

- **Identify, a board with no USB serial number (#8482):** the Digilent Adept chip of the Basys2 / Nexys2 gives WebUSB no
  serial-number descriptor; `core/adept.js` `adeptSerial` reads the board's own from its EEPROM (the firmware's vendor
  request 0xE4, read only), `core/usb-program.js` `usbSerial` / `knownSerial` (read once a device) for the browser's
  Identify candidates and its Program's `grantedBoard`. A board with no serial number at all still signals in the browser,
  and on the local server when it is the only one of its kind (the MCP's `program_board identify` says so); the dialog's
  Show Sign follows the candidate's `signal`, and the only board of its kind with none can be chosen (This One: any board
  of its kind).
