In short:

- **The Lattice iCEstick:** a new board, the iCE40-HX1K on a USB stick. Choose it in New Project; Silinx writes its pins
  as a PCF and builds every example for it with the Silinx toolchain. Configure Target Device writes the `.bin` into its
  SPI flash, from the browser or the local server. The Board Emulator draws it as the real board.

In detail:

- **The Lattice iCEstick (#6637):** `icestick` and `icestick-vga` (core/boards-icestick.js), an iCE40HX1K-TQ144. Its pins
  come from IceStorm's icestick.pcf and Amaranth's icestick.py: the 12 MHz clock, LED1..LED5 (D1..D4 red, D5 green), the
  FT2232H's second channel as a UART (rx, tx) and the IrDA transceiver (irda_tx, irda_rx, irda_sd). The examples' parts are
  on a breadboard: the switches on J1, the buttons and the display's anodes on J3, the segments on the Pmod J2 (vga's colours
  on the Pmod, its syncs on J3). All twelve examples fit its 1280 LUTs and build to its 32220-byte `.bin` (`ICE40_TARGETS`).
  The only warnings are led<5..7>, which have no pin (none on gates, vga and isqrt). The FT2232H writes its N25Q032A flash
  (openFPGALoader -b ice40_generic, or WebUSB), as on the iCEBreaker. The CRAM (iceprog -S) is not offered: it needs a change
  to the board. The Board Emulator draws it (web/js/emulator-icestick.js). The MCP's list_devices and new_project take it.
  Tests: icestick (the board data, its PCF, a build with no warnings, the MCP), examples, programmer, usb-program,
  uart-example, UI icestick (New Project in English and Portuguese, the drawing, the emulated LEDs, Portuguese).
