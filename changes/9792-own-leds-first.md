In short:

- **The FPGA examples light the board's own LEDs first on three more boards:** the Tang Nano 9K's six, the UPduino's and the
  OrangeCrab's RGB LEDs. The other LEDs stay on the header, a breadboard.
- **gates-fpga lights the board's own LEDs too,** where another example does, by an inverter in its drawing where they light
  at '0'.

In detail:

- **The board's own LEDs first (#9792):** a new project's `led<0..5>` on the Tang Nano 9K's LED1 to LED6 (at 1.8 V),
  `led<0..2>` on the UPduino's and the OrangeCrab's RGB LEDs, by the same `first` as the Tang Nano 20K's (#8770); the display
  stays on the header. blinky-fpga's light crosses the OrangeCrab's three, whose header has no room for the others. A project
  made before keeps its pins. Tests: own-leds, bare-boards, board-example-bench, tangnano9k; the Gowin references made again
  with Apicula's gowin_pack.
- **gates-fpga's LEDs' inverter (#9753, #9792)** on every board whose own LEDs come first and light at '0' (the Tang Nano 9K
  and 20K, the Tang Primer 20K, the MachXO3LF Starter Kit, the Certus-NX Versa…), its test bench and its Try it stimuli with
  it. `topGenerics` (core/board-constraints.js) says it to what gives the pins. Test: example-levels.
