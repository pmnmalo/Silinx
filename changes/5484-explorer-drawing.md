In short:

- The System Emulator's Explorer 16/32 is drawn as the User's Guide's figure shows the board. Its parts are where
  they are and in proportion. Its silkscreen names are added. The I/O pin access headers J46 and J48 are 2x25. The
  EEPROM (U5) and the USB-UART's MCP2221A (U10) are drawn. The Pmod, JTAG and PICkit header footprints are empty
  holes, as on the board.

In detail:

- **The Explorer 16/32's drawing from its User's Guide (part of #5484, #5636):** every part's place and size is
  measured on the User's Guide's figure of the board's features (DS50002574, page 3). The board there is 636 x 459 of
  its pixels; the drawing's 708 x 510 is 1.113 of them, and the headers' 0.1 inch pitch is 11.4 of the drawing's.
  Moved to their places: the LCD (LCD1, its header J15), R6, the PIM socket (U1A), the LEDs, the buttons, the
  temperature sensor (U4), the mikroBUS sockets' rows (J20, J21) and the board's name. Added:
  - the 25LC256 (U5) with its jumper J27, the crystals Y2 and Y3, the MCP2221A (U10), JP2 and the PIM current jumper;
  - the footprints, which are not fitted: Pmod JA and JB (J16, J17, 2x6), J47 and J49 (2x25), the JTAG J13 (2x7),
    the PICkit header J14 (6), and the prototype area;
  - the silkscreen names of the connectors (J12, J18, J24, J32, Serial…).
- **J46 and J48 2x25 (part of #5484):** as the schematic has them (they were 2x24). The colours and look are still
  the photo's (#5579). The UI test system-emu-explorer counts each header's and footprint's pins, finds U5 and U10,
  and reads the silkscreen names, in both interfaces.
