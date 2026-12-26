In short:

- **What the simulation of a device leaves out, said:** the console says it once when a bench runs or a device is tried,
  Part Info shows the whole of it, and a program that uses something not simulated (an Arduino's SPI as a peripheral, a
  Pico's second core, a PIC24's I²C slave mode) is warned; in English and in Portuguese.

In detail:

- **Each engine's notes reach the user (#5499):** what it models, approximates and leaves out, kept beside the engine and by
  kind of device (`core/bench-kinds.js`). Simulate Bench, Simulate Device and Try it say what is not simulated, one line for
  the devices that share an engine, once a project while the page is open; a board's, a chip's and an instrument's Part Info
  has a section, Simulation, with every note; the MCP's `check_drawing` of a bench, `simulate` and `try_it` say the lines
  (`notSimulated` in their data), and `part_info` the notes. The Zybo Z7's, the Arty Z7's and the
  PYNQ-Z1's say too which of the board's own parts are not simulated (HDMI, audio, Ethernet…).
- **A use of what an engine leaves out warned, once a run (#5499),** where nothing said it: an Arduino's SPI and TWI as a
  peripheral, its analog comparator, timer 2's own crystal; a Pico's SPI and I²C as a peripheral, its second core, a C
  program's USB; what an MQTT client asks the broker for (QoS 1 and 2, a last will, authentication, TLS, a session kept);
  an FPGA module's input on a second clock of its board, which a run does not drive. umqtt's `set_last_will` no longer fails.
- **The micro:bit's notes put right (#5499):** they had its compass, sound, microphone, radio, UART, I²C and SPI as left out,
  and they are simulated. The PIC16F877A's data EEPROM is left out whole, its reads too.
