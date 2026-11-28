In short:

- **A processor board's own serial port and pins in the System Emulator:** an Arduino's `Serial` and the Explorer
  16/32's USB-UART are a terminal of their own (what the program prints shows there, a line typed reaches it), and an
  Arduino's, a Pico's or an ESP32's header pin is clicked to hold it at 0 or 1 or to make it a push button, so a board
  alone can have its UART echo and its buttons examples.

In detail:

- **A board's USB serial port as a terminal (#5885):** an Arduino Uno's or Nano's `Serial` (D1, D0) and the Explorer
  16/32's USB-UART (RF5, RF4) are the terminal `<id>.usb` when the board is alone in its System (a Board project), no link takes the UART and no shield or GPIO wire uses its
  pins, at the node's UART's baud and frame when it declares one, else 9600 8N1 (core/system-usb-serial.js); its Real
  Board… joins the board's own port. The Pico's and the ESP32's console stays their REPL's.
- **Header pins as inputs (#5885):** in the System Emulator a free header pin of an Arduino, a Pico or an ESP32 opens a
  menu (Not driven, Held at 0, Held at 1, Push button to 0 or to 1); a held pin's click turns it over, a push button is
  pressed while held down; each change said in the console; translated (web/js/system-emu-pins.js). The MCP's `simulate`
  holds one with a control `{ node, control: 'D2', value: 0 | 1 | 'z' }` (the Explorer's port pins too), types into
  `<id>.usb` with `type`, and says the pins held in the board's line (core/system-controls.js, core/system-emu-pins.js).
