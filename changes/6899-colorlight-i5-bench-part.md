In short:

- **The Colorlight i5 on the bench:** the Circuit editor's Boards have the Colorlight i5, drawn as the Board Emulator draws
  it; a project on it gets it as its bench's board.

In detail:

- **The Colorlight i5 as a circuit's part (#6899):** `fpga-colorlight-i5` (core/circuit-boards.js), its extension board's
  headers P2…P6 (2 x 15) pad by pad, after the board's published pinout (core/boards-ulx3s.js `I5_HEADER_PADS`), numbered as
  a ribbon cable's header (P2_1…P6_30, pin 1 the square pad, the odd pins on the outer row); each FPGA ball a pin at 3.3 V,
  its 5V, 3V3 and GND the breadboard's power, NC not a pin; P1 (the Ethernet's) drawn, not pins. Drawn by the Board
  Emulator's drawing (web/js/emulator-colorlight-i5.js `colorlightI5Art`, its own parts alone: `colorlightI5BoardPlaces`), its
  headers now on one 0.1 inch grid. A project on the i5 gets it as its bench's board (set_design_properties: "the
  Colorlight i5 now", no longer its device's name). Part info in Portuguese; docs/SYSTEMS.md. Tests: circuit-boards,
  circuit-coverage, mcp-circuit, mcp-colorlight-i5, UI circuit-boards (and its Tang Nano 20K, #6641) and colorlight-i5 (the
  part under a breadboard, its pins on its pads, its 5V and GND on the rails, Check, Try it, Part info, Portuguese).
