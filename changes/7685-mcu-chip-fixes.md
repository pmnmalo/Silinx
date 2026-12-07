In detail:

- **A bare microcontroller chip's language, Part info and Change… message (#7685, after #7662):** its Design row's badge is
  its board's language, C (an Uno's), no longer an FPGA's default VHDL (core/project-nodes.js: the project's Preferred
  Language an FPGA's alone); its Part info says its package's form (a DIP's pins along its two long sides) and that it
  runs as its board, each pin that board's (its PD0 the Uno's D0), its supply's, crystal's and reset's pins not simulated
  (core/circuit-part-info.js); a processor board's Change… to what it is already says "atmega328p is already the
  ATMEGA328P PDIP28" (no article to choose). Tests: mcu-chips, device-change-mcu (unit), the UI test chips-group (its badge).
