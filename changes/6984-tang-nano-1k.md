In short:

- **The Sipeed Tang Nano 1K:** a new board, its GW1NZ-1. Choose it in New Project; Silinx writes its pins as a CST and builds the
  examples for it with the Silinx toolchain (all but stopwatch, too big for its 1152 LUTs, isqrt, uart and micro80), their LEDs
  and switches on one header, their display and buttons on the other and its keys, the display's first three digits on its RGB
  LED's lines. Configure Target Device loads the `.fs` into the FPGA from the local server. The Board Emulator draws it as the real
  board, and the Circuit editor's Boards have it, its headers' pins each its FPGA's pin.

In detail:

- **The Sipeed Tang Nano 1K (#6984):** `tangnano1k` and `tangnano1k-vga` (core/boards-tangnano9k.js), a GW1NZ-LV1QN48C6/I5 (the
  GW1NZ-1 in the device database: 1152 LUTs, 864 flip-flops, 4 block SRAMs, no DSP, one PLL; its IDCODE 0x0100681b). Its pins come
  from Sipeed's schematic (its headers P4 and P5, 1 x 20 each, `TANG1K_P4`, `TANG1K_P5`), pinout diagram and constraint files (the
  27 MHz clock, the RGB LED's R, G and B, active low, the keys A and B, pulled up); all its pins at 3.3 V. The examples' LEDs and
  four switches on P5, their display, BTN2 and BTN3 on P4 (BTN3 on P4_13: P4_2's pin 27 is one nextpnr routes an input from by a
  clock's wires, a warning; the segment CG there), the display's AN0..AN2 on the RGB LED's lines, its DP on READY's pin, BTN0 and
  BTN1 the keys; vga's VGA on P4's pins 1..9 and 13. Eight build (`GOWIN_TARGETS`; not stopwatch, 1262 LUTs, refused at its
  synthesis; nor isqrt nor micro80, 8 switches; nor uart, no UART on the board), with no warnings, their `.fs` byte for byte
  Apicula 0.32's own gowin_pack's (test/fixtures/gowin-pack/apicula-0.32-gw1nz-1.json). Loaded by openFPGALoader -b tangnano1k
  (not verified on a board; not from the browser). The Board Emulator draws it after its pinout diagram
  (web/js/emulator-tangnano1k.js), its breadboards over P5 and under P4. The Circuit editor's part `fpga-tangnano1k` (and its + VGA
  board), as the Tang Nano 4K's: P5_1…P5_20 and P4_1…P4_20, each its FPGA's pin, its 5V, 3V3 and GND the breadboard's power, its
  BL702's three GPIO drawn, not pins; Part info in English and Portuguese. The MCP's list_devices, new_project and
  set_design_properties take it. Docs. Tests: tangnano1k, examples-gowin-1k, gowin, gowin-iologic, mcp-gowin, programmer,
  mcp-tangnano1k, circuit-boards, circuit-coverage, mcp-circuit, board-name, emulate-boards, tangprimer20k, hex-colours, UI
  tangnano1k (New Project in English and Portuguese, the drawing, the emulated keys, the Circuit editor's part, Portuguese), UI
  emu-boards, UI circuit-boards, UI tangnano20k.
