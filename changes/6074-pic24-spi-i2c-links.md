In short:

- A PIC24 node (the Explorer 16/32) has SPI and I²C links in a System, the PIC24 the master, as an Arduino's. Its SPI
  buses are its mikroBUS sockets' (`mikroBUS_A`, `mikroBUS_B`); its I²C bus is `I2C1`.

In detail:

- **The PIC24's SPI and I²C links (#6074, part of #5484):** the Explorer 16/32's buses in the board database
  (`core/system-doc.js`), from its schematic's mikroBUS sockets:
  - SPI `mikroBUS_A`: SCK RG6, MOSI RG8, MISO RG7, SS RG9;
  - SPI `mikroBUS_B`: SCK RB0, MOSI RF8, MISO RD2, SS RB2;
  - I²C `I2C1`: SCL RA14, SDA RA15.
- **Wiring and rules:** the program maps an SPI module to a socket's pins through PPS, and SS is its own pin. The
  System editor's + SPI and + I²C, and the MCP's `edit_system`, add the board's next bus. The check, the plan's wires
  and the run are the Arduino's. silinx-pic24 now puts the modules' words and events on the pins, and the node's
  fidelity notes say so.
- **Tests:** system-pic24-buses (an SPI link with the spi-avr example's FPGA: 41 42 43 sent, 00 42 43 back; an I²C
  link with the i2c-avr example's: 07 written, the switches' 5A read; both checked with no warning, their wires,
  no warnings run); system-sim-pic24 (the board's buses); mcp-system-pic24 (edit_system's buses, check_system's
  description, a third SPI and another I²C refused).
