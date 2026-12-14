In short:

- **The right USB board for every FPGA board:** a Starter Kit, a Papilio One, an EDGE Spartan 6 or an Intel DE board is
  matched by its own programmer's USB id (its Platform Cable, FT2232, USB-Blaster), no longer by Digilent's, so a connected
  Basys2 is never taken for one of them.

In detail:

- **FPGA boards' USB ids (#8485):** `core/bench-usb.js` `fpgaUsbIds`: the programmer the browser drives, a Digilent Adept
  board's vendor 1443 for djtgcfg's and adepttool's boards only, else its own tools' cable (`CABLE_USB`: Xilinx's embedded
  Platform Cable, the FT2232, the USB-Blaster and USB-Blaster II); none for a board programmed through an external cable.
  `core/bench-program.js` `toolBoard` gives openFPGALoader `--ftdi-serial` only for an FTDI cable; Identify refuses the
  others' boards, said (its MCP's `program_board identify` too).
