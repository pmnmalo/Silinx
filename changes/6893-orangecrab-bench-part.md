In short:

- **The OrangeCrab on the bench:** the Circuit editor's Boards have the GsD OrangeCrab and the OrangeCrab + VGA, drawn as the
  Board Emulator draws them, a Feather board across a breadboard's channel; a project on it gets it as its bench's board.

In detail:

- **The OrangeCrab as a circuit's part (#6893):** `fpga-orangecrab` (core/circuit-boards.js), its J2 (16 pins, pin 1 RST
  at the USB end) and J1 (12 pins) 0.8 inch apart across a breadboard's channel, their pins named as its silkscreen (A0…A5,
  SCK, MOSI, MISO, 0, 1; 13…5, SCL, SDA), each its FPGA's ball at 3.3 V; its VUSB (5 V), 3V3 and GND the breadboard's
  power; VBAT, EN, RST and AREF drawn, not pins. `fpga-orangecrab-vga`: its VGA module over J2's A0…A5, SCK, MOSI, MISO
  and 0. Drawn by the Board Emulator's drawing (web/js/emulator-orangecrab.js orangecrabArt, its own parts alone:
  orangecrabBoardPlaces, its button btn0 now centred on its switch, as the emulator's). A project on the OrangeCrab gets
  it as its bench's board (set_design_properties: "the GsD OrangeCrab now", no longer its device's name, #6888). Part
  info in Portuguese; docs/SYSTEMS.md. Tests: circuit-boards, circuit-coverage, mcp-circuit, mcp-orangecrab, UI
  circuit-boards and orangecrab (the part across a breadboard, its pins on its pads, its power, Part info, Portuguese).
