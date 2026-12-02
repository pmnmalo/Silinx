In short:

- **The OrangeCrab:** a new board, Good Stuff Department's ECP5-25F on a Feather board. Choose it in New Project; Silinx
  writes its pins as an LPF and builds every example for it with the Silinx toolchain. Configure Target Device writes the
  `.bit` into its SPI flash through its DFU bootloader, from the browser or the local server. The Board Emulator draws it as
  the real board.

In detail:

- **The GsD OrangeCrab (#6639):** `orangecrab` and `orangecrab-vga` (core/boards-ulx3s.js, the ECP5's boards), an LFE5U-25F in
  csfBGA285 at speed 8 (the r0.2 and the r0.2.1: the same pins). Its pins come from its examples' orangecrab_r0.2.pcf and
  its PCB's Feather headers: the 48 MHz clock, the RGB LED (rgb_n, active low), the button btn0 (btn_n, active low, on the
  DDR3's 1.35 V bank: SSTL135_I) and the reset (rst_n). The examples' parts are on a breadboard on its headers' 20 I/O pins:
  LD0, LD1, SW0..SW3, BTN0, BTN1 and the 4-digit display (vga's colours and syncs, its buttons and a switch, on the
  orangecrab-vga). All twelve examples build to its 582370-byte `.bit`, every clock met at 48 MHz (`ECP5_TARGETS`); the
  ports it has no pin for are warned: led<2..7>, btn<2..3> (pong, stopwatch, clock; btn<2> of lock), sw<4..7> (isqrt,
  micro80) and the UART's rx and tx (it has no USB-UART: its USB goes to the FPGA); gates and vga have none. Its DFU
  bootloader (1209:5af0, the button held as the board is plugged in) writes the `.bit` into its SPI flash: the local
  server's openFPGALoader -b orangecrab (a board's programmer may now name its target: the flash, not the SRAM), or the
  browser over WebUSB (core/dfu.js, USB DFU 1.1, loaded only when it programs). The Board Emulator draws it after its
  PCB (web/js/emulator-orangecrab.js: its orange solder mask, every part where it is, its silkscreen, its RGB LED and its
  button emulated, the breadboards over and under it). The MCP's list_devices, new_project and set_design_properties take
  it. Tests: examples-ecp5 (every example on it, its warnings), emulate-boards, dfu, usb-program, programmer,
  mcp-orangecrab, UI orangecrab (New Project, the emulator, its + VGA board, Portuguese).
