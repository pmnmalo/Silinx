In short:

- **Try it:** an FPGA board no longer shows phantom serial bytes when its design puts an I²C bus on the serial port's pin.

In detail:

- **A board's serial port, a UART's only (#9170):** a bidirectional port on the board's serial TX pin (i2c-avr's SDA on the
  Basys2's JA2, the PmodUSBUART's TX) is no serial port (`core/uart.js` uartBit): Try it decodes no bytes from its I²C
  traffic ("serial "þþþþÿ"" before), the interface's serial terminal and the MCP's `try_it` alike.
