In short:

- **The Colorlight i5:** a new board, an ECP5 LFE5U-25F on the i5 module, in its usual extension board. Choose it in New
  Project; Silinx writes its pins as an LPF and builds every example for it with the Silinx toolchain, their LEDs, display,
  switches and buttons on the extension board's Pmods. Configure Target Device loads it from the local server. The Board
  Emulator draws it as the real board.

In detail:

- **The Colorlight i5 (#6640):** `colorlight-i5` (core/boards-ulx3s.js, the ECP5's boards), the i5 v7.0 module, an
  LFE5U-25F-6BG381C. Its pins come from LiteX's colorlight_i5.py and the extension board's pinout: the 25 MHz clock, the
  module's LED D2 (`led_n`, active low), the DAPLink's serial port (rx, tx). The examples' LEDs are on a breadboard on the
  Pmod P5 (`led`, active high), and their display, switches, buttons and VGA on the other Pmods of P2..P6 (group `Headers`,
  LiteX's pmodc..pmodl), leaving out the pins the LED, the button K18 and the serial port share. All twelve examples build
  to its 582369-byte `.bit` with no warning, the 25 MHz met (`ECP5_TARGETS`). Configure Target Device runs openFPGALoader
  -b colorlight-i5 on the local server (its DAPLink is a CMSIS-DAP: no WebUSB driver). The Board Emulator draws it after the
  extension board's photo and pinout (web/js/emulator-colorlight-i5.js: its headers, the HDMI and USB-C connectors, the
  module in its slot; the LEDs and the modules on its headers on the breadboard under it). The MCP's list_devices,
  new_project and set_design_properties take it. Tests: colorlight-i5 (the board data against LiteX's pins and the pinout,
  its LPF, a build with no warnings, the programmer), examples-ecp5, emulate-boards, programmer, uart-example, mcp-colorlight-i5,
  UI colorlight-i5 (New Project in English and Portuguese, the drawing, the emulated LEDs, Portuguese).
