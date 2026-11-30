In short:

- **The Arduino's and MicroPython's APIs in the editor:** a sketch completes the Arduino's functions and constants
  (`pinMode`, `millis`, `Serial.println`…), a Python program MicroPython's or CircuitPython's modules (`machine.Pin`,
  `time.sleep_ms`, `digitalio`…), and a pin's methods after its dot; while a call is typed its signature is shown above
  it, the current argument in bold; hovering over a name explains it, in English or Portuguese.

In detail:

- **The editor's APIs (#6507):** `core/editor-api.js` holds the Arduino's (its functions and constants, Serial, Wire,
  SPI), MicroPython's (machine with Pin, PWM, ADC, I2C, SPI, UART and Timer; time; rp2; network) and CircuitPython's
  (board, digitalio, analogio, pwmio, busio, time), each name with its signature and a line of help in English and
  Portuguese; a Python program's by what it imports. `web/js/editor-words.js` completes them (a module's or a class's
  members after a dot, a name made of a class too: `led = Pin(…)`), shows a call's signature above it while its
  arguments are typed and a name's signature and help on hover. The view only: no MCP tool. `test/editor-api.test.js`,
  `test/ui/editor-api.test.js`.
