In detail:

- **The Explorer 16/32's pins in a data module (#6117):** `PIM_PINS` and `EXPLORER_1632` move as they are to
  `explorer1632-pins.js`, which `explorer1632.js` and the entry re-export, so a page draws the board without loading the
  emulator. No change of behaviour.
