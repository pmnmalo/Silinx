In detail:

- **The Explorer 16/32 drawn without the PIC24 emulator (#6117, part of #5093):** the circuit's Explorer 16/32 part
  (`core/circuit-boards.js`) took the PIM's pin table from silinx-pic24's index, which brought the whole emulator back
  into the page's start (743 modules, over `test/boot-size.test.js`'s budget, so every pull request's `related-tests`
  failed). It now imports the board's pins' data module (`explorer1632-pins.js`): 706 modules, 3,752 KiB minified.
  The budget follows (712 modules, 3,800 KiB), and the HDL editor's guard (#6063) joins the test. Tests: boot-size,
  explorer1632-pins (the tables the same through each module, as the schematic gives them, no import).
