In short:

- **A board's interfaces on the bench:** a board part's Properties in the Circuit editor add, change and remove its
  interfaces (UART, GPIO, SPI, I²C, MQTT), as the System editor's side panel did.

In detail:

- **A bench board part's interfaces edited in its Properties (#6656):** an FPGA board's + UART, + GPIO, + SPI, + I²C
  (a Zynq's + PS UART), a microcontroller board's + GPIO, its board's SPI and I²C buses and a Pico W's + MQTT; each
  interface's name, signals, baud and frame, rate and mode, pins and direction; Remove Interface (a microcontroller's
  UARTs stay). Each edit is core/bench-node.js editInterface, the System editor's checks and words (a refusal in the
  console), written back onto the part; a renamed interface's cables follow it, a removed one's (and a broker's MQTT
  links) go with it (web/js/circuit-node-ifaces.js). The MCP's edit_circuit has the same edits, its `interface`
  operation.
