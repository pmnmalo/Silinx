In short:

- **The Sipeed Tang Primer 25K:** a new board, its GW5A-25A SoM on its Dock. Choose it in New Project; Silinx writes its pins
  as a CST and builds the examples for it with the Silinx toolchain (all but micro80), their LEDs, switches, buttons and display
  on the Dock's Pmods and its header J3. Configure Target Device loads the `.fs` into the FPGA from the local server. The Board
  Emulator draws it as the real board.

In detail:

- **The Sipeed Tang Primer 25K (#6642):** `tangprimer25k` and `tangprimer25k-vga` (core/boards-tangnano9k.js), a
  GW5A-LV25MG121NC1/I0 (the GW5A-25A of gowin_pack's port, #6864). Its pins come from LiteX's board and its TangPrimer25KDock
  and Sipeed's constraint files: the 50 MHz clock, the Dock's two LEDs on the FPGA's READY and DONE pins, its keys S1 and S2
  (active high, pulled down), the BL616's UART, every bank at 3.3 V (the LEDs' and keys' levels not verified on a board). The
  GW5A-25A's pack writes READY and DONE as I/O pins (open-flow-steps.js, as LiteX's ready_as_gpio and done_as_gpio), the `.fs`
  of a design on them Apicula's byte for byte. The examples' LEDs on the Pmod J4, switches on J5, buttons on J6, display (or
  vga's VGA) on J6 and the header J3; eleven build (`GOWIN_TARGETS`; not micro80, nextpnr's hold violations on its block RAM, as
  on the Tang Nano 20K, #6847), with nextpnr's warnings of nets routed through the general routing only, their `.fs` byte for
  byte Apicula 0.32's own gowin_pack's (test/fixtures/gowin-pack/apicula-0.32-gw5a-25a.json). Loaded by openFPGALoader -b
  tangprimer25k (not from the browser: its JTAG does not program the GW5A). The Board Emulator draws it after its photo
  (web/js/emulator-tangprimer25k.js), the breadboard under the Dock. The MCP's list_devices and new_project take it. Tests:
  tangprimer25k, examples-gowin-25k, gowin, gowin-pack-gw5a, programmer, mcp-tangprimer25k, UI tangprimer25k (New Project in
  English and Portuguese, the drawing, the emulated LEDs and keys, Portuguese), UI emu-boards.
