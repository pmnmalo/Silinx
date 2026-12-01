In short:

- **The + VGA boards on the bench:** the iCEBreaker + PmodVGA, the ULX3S, STEP-MXO2, MachXO3LF Starter Kit and Tang Nano
  9K + VGA are parts of the Circuit editor's Boards, each its board drawn with its VGA module over the pins it covers.

In detail:

- **The + VGA boards' bench parts (#6753, part of #6590; Pedro's choice):** each a part of its own (`fpga-<board>-vga`),
  drawn as its base board with its VGA module over the header pins it covers (core/circuit-boards.js `VGA_OVER`;
  web/js/circuit-draw-board.js: a black board, its blue DB-15, its name): those pins are not the part's, its other pins
  are kept. The iCEBreaker's PmodVGA covers both its Pmods (no pins left); the ULX3S's VGA board J1's rows GP0..GP7 and
  GN0..GN7; the STEP-MXO2's P2_7..P2_16; the MachXO3LF Starter Kit's J8_3..J8_14; the Tang Nano 9K's J7_1..J7_10. Every
  pin of their VGA is under their module (test). A System of one of them goes onto a bench. Part info in English and
  Portuguese. Tests: circuit-boards, bench-system, mcp-bench-cables, mcp-circuit, circuit-coverage, UI circuit-boards
  and circuit-board-look-vga (Portuguese too). The GateMate + VGA follows its board's part (#6748).
