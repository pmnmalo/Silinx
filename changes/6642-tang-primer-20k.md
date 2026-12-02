In short:

- **The Sipeed Tang Primer 20K:** a new board, its GW2A-18C SoM on its Dock. Choose it in New Project; Silinx writes its pins
  as a CST and builds every example for it with the Silinx toolchain, the examples' LEDs, switches, buttons and display on the
  Dock's four Pmods. Configure Target Device loads the `.fs` into the FPGA, from the browser or the local server. The Board
  Emulator draws it as the real board. The Tang Primer 25K (a GW5A-25) is not supported yet.

In detail:

- **The Sipeed Tang Primer 20K (#6642):** `tangprimer20k` and `tangprimer20k-vga` (core/boards-tangnano9k.js), a
  GW2A-LV18PG256C8/I7 (the GW2A-18C in core/devices-gowin.js, Gowin's DS102; nextpnr-himbaechel-gowin's device, family
  GW2A-18C). Its pins come from Sipeed's sipeed_tang_primer_20k.cst and LiteX's board: the 27 MHz clock, LED0..LED5, the keys
  S0 (rst_n) and S1..S4 (btn_n, at 1.5 V in the DDR3's banks), the BL702's UART; the DIP switch's SW2..SW5 (dip_n, 1.5 V, a
  pull-up) and the Dock's Pmods from basics-graphics-music's board file (not verified on a board). The examples' LEDs on Pmod 0,
  switches on Pmod 1, buttons and display (or vga's VGA) on Pmods 2 and 3; all twelve build with no warnings
  (`GOWIN_TARGETS`), their `.fs` (gowin_pack's port for the GW2A-18C, #6848) byte for byte Apicula 0.32's own gowin_pack's
  (test/fixtures/gowin-pack/apicula-0.32-gw2a-18c.json). Its IDCODE 0x0000081b (core/open-bitstream.js, core/adept.js): loaded by openFPGALoader -b
  tangprimer20k or over WebUSB through the Dock's BL702. The Board Emulator draws it after its photo
  (web/js/emulator-tangprimer20k.js), the Dock's DIP switch emulated as switches (core/emulate.js). The MCP's list_devices and
  new_project take it. The Tang Primer 25K is left out: Silinx's gowin_pack does not write the GW5A (#6642). Tests:
  tangprimer20k, examples-gowin, gowin, emulate, programmer, usb-program, mcp-tangprimer20k, UI tangprimer20k (New
  Project in English and Portuguese, the drawing, the emulated LEDs and keys, Portuguese).
