In short:

- **The GateMate Evaluation Board drawn:** the Board Emulator draws Cologne Chip's GateMate FPGA Evaluation Board as the
  real one, and the Circuit editor's Boards have it, its Pmods' pins.

In detail:

- **The GateMate Evaluation Board drawn, and its bench part (#6748, part of #6590):** the Board Emulator's drawing of the
  `gatemate-evb` board (`web/js/emulator-gatemate-evb.js`, after Cologne Chip's DS1003 and its board dimensions: 160 x
  100 mm, its blue PCB, the Pmods J17A and J17B on its top edge, the GPIO bank connectors J18, J19, J2, J1, J9 and J10,
  the SPI and JTAG headers, both USB connectors, SW1, SW2, the status LEDs, D1..D8 and SW3 where they are, with their
  silkscreen's names) in place of its rows of parts, the examples' LEDs on a breadboard over bank NA's header, their
  display over the Pmods, their switches and buttons under bank SA's header. The Circuit editor's Boards have it alone:
  its pins J17A_1…J17A_12 and J17B_1…J17B_12, each its FPGA's GPIO of bank NB, their GND and 3V3 supplies (the GPIO bank
  connectors, 1.27 mm apart, off the circuit's grid, drawn, not pins); placed on a System's bench, it is an FPGA node of
  its board, and an old System project on it now moves onto a bench. Not its `gatemate-evb-vga` variant.
