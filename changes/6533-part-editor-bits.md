In short:

- Circuits: the Part editor places LEDs, displays, switches, buttons, texts and potentiometers on a part, and lists its
  test steps with what each got.

In detail:

- **The Part editor's bits and tests, phase 4b (#6533, #6394):** its toolbar's bit tools after the select arrow (LED,
  Display, Slide switch, Button, Text, Potentiometer): a click on the canvas places a bit there (its name the next free
  one of its kind, its pins guessed from the part's), dragged then by half steps; its section of the Properties panel
  (`web/js/part-editor-bits.js`: its name, its pins among the part's, its colour, a display's segments, a text's
  texts, a potentiometer's ends, wiper and resistance; Remove Bit). Its Tests section: a step a row, its levels written
  `A=1 B=0` (a text that is not levels said in the console), what it got when the part was run as an import runs it (✓,
  ✗ with the step's outcome in its tip). The edits: `core/part-edit-bits.js`. Portuguese labels; docs: circuits. Tests:
  part-edit-bits, UI part-editor (the tools, placed, set, dragged, the steps' outcomes, saved, Portuguese).
