In short:

- **The Sipeed Tang Nano 4K:** a new board, its GW1NSR-4C. Choose it in New Project; Silinx writes its pins as a CST, each at its
  bank's voltage, and builds the examples for it with the Silinx toolchain (all but isqrt, uart and micro80), their display, LEDs,
  switches and buttons on its two headers and its keys. Configure Target Device loads the `.fs` into the FPGA from the local
  server. The Board Emulator draws it as the real board, and the Circuit editor's Boards have it, its headers' pins each its
  FPGA's pin.

In detail:

- **The Sipeed Tang Nano 4K (#6961):** `tangnano4k` and `tangnano4k-vga` (core/boards-tangnano9k.js), a GW1NSR-LV4CQN48PC6/I5 (the
  GW1NSR-4C in the device database: DS861, Apicula's QN48P pinout; its IDCODE 0x0100981b). Its pins come from Sipeed's constraint
  files (the 27 MHz clock, the LED, the keys KEY1 and KEY2, active low and pulled up), its pinout diagram (the two 22-pin headers,
  the banks at 1.8, 2.5 and 3.3 V) and LiteX's board (the headers P6 and P7, `TANG4K_P6`, `TANG4K_P7`); each pin's I/O standard
  its bank's (`tang4kStandard`, the resources' `pinIostandards`). The examples' display on P7 (its DP on the LED's line), their
  LEDs, four switches, BTN2 and BTN3 on P6 (no configuration pin among them), BTN0 and BTN1 the keys; vga's VGA on P7's pins 1..10.
  Nine build (`GOWIN_TARGETS`; not isqrt nor micro80, 8 switches, nor uart, no UART on the board), with no warnings, their `.fs`
  byte for byte Apicula 0.32's own gowin_pack's (test/fixtures/gowin-pack/apicula-0.32-gw1ns-4.json). Loaded by openFPGALoader -b
  tangnano4k (not verified on a board; not from the browser). The Board Emulator draws it after its pinout diagram
  (web/js/emulator-tangnano4k.js), its breadboards over P7 and under P6. The Circuit editor's part `fpga-tangnano4k` (and its + VGA
  board), as the Tang Nano 9K's: P7_1…P7_22 and P6_1…P6_22, each its FPGA's pin at its bank's volts, its 5V, 3V3 and GND the
  breadboard's power, its 1V8 and 2V5 drawn, not pins (core/circuit-boards.js kitBoard takes a pin's volts); Part info in English
  and Portuguese. The MCP's list_devices, new_project and set_design_properties take it. Docs. Tests: tangnano4k,
  examples-gowin-4k, gowin, mcp-gowin, programmer, mcp-tangnano4k, circuit-boards, circuit-coverage, mcp-circuit, board-name,
  emulate-boards, UI tangnano4k (New Project in English and Portuguese, the drawing, the emulated keys, the Circuit editor's part,
  Portuguese), UI emu-boards, UI circuit-boards.
