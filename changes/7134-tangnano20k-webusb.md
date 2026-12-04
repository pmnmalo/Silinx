In short:

- **The Tang Nano 20K programmed from the browser:** its FPGA loaded over WebUSB through the on-board BL616, as the Tang
  Nano 9K and the Tang Primers are.

In detail:

- **The Tang Nano 20K over WebUSB (#7134):** the board's `webusb: 'ft2232'` (its BL616 the `ft2232` cable of openFPGALoader
  1.2.0's `tangnano20k`): the browser edition loads its `.fs` into the GW2AR-18C's SRAM by the GW2A-18C's path
  (`core/ftdi-jtag.js` programGowinSram, its IDCODE 0x0000081b on the chain); another device's `.fs` refused. Not verified
  on a board. Tests: usb-program (an emulated chain), tangnano20k, UI standalone-program (the program page, in Portuguese too).
