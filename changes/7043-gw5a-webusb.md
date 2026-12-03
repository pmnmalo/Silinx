In short:

- **The Tang Primer 25K programmed from the browser:** its FPGA loaded over WebUSB through the Dock's USB-JTAG, as the Tang
  Nano 9K and the Tang Primer 20K are.

In detail:

- **The GW5A-25A's SRAM over WebUSB (#7043):** the browser edition loads the Tang Primer 25K's `.fs` through the Dock's BL616
  (an FT2232 to openFPGALoader, as LiteX's board says), as openFPGALoader 1.2.0 loads a GW5A (`core/ftdi-jtag.js` loadGw5a):
  RELOAD and a million clocks; after a failed boot (the status's timeout, failed second boot or bad command) its 0x3F; the
  SRAM erased until, from the second time, DONE is low; the data, then its checksum (0x0A and the sum of the frames' 16-bit
  words, `core/open-bitstream.js` gowinFsChecksum, openFPGALoader's FsParser's) and 0x08; DONE read in the status. The board's
  `webusb: 'ft2232'`; its GW5A-25A on the JTAG chain (`core/adept.js`). Not verified on a board. Tests: ftdi-jtag (the emulated
  GW5A: the instructions in their order, a failed boot, a wrong checksum), open-bitstream (the checksum: plain, compressed, the
  GW1N-9's, a real GW5A `.fs`), usb-program, tangprimer25k, UI standalone-program.
