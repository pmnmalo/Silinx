In short:

- **Try it: the inputs changed in its panel too:** in every editor (the schematic, the circuit, the part, the state
  diagram, the ASM chart, the Petri net), each input in Try it's panel is a button that a click toggles, as its switch on
  the drawing; a push button is held, a bus's value typed (hex, binary or decimal, ↑ / ↓).

In detail:

- **Try it's inputs in its panel, one control in every editor (#8214):** `simInputControls` (web/js/sim-panel.js), the
  state diagram's and the ASM chart's, is the schematic's, the circuit's and the bench's, the part's and the Petri
  net's too (its check boxes and number fields gone): a bit's button `name = 1`, green while 1, toggling it through the
  drawing's own code (the schematic's marker, the circuit's switch or DIP lever, the part's pin); a push button pressed
  while held (the mouse or Space); a clock source's level shown, disabled; the schematic's clock marker's button a
  clock cycle; a bus's field, in the schematic in its Buses' format, a value typed (0x1F, 0b101, decimal) set by Enter or
  by leaving it, ↑ / ↓ adding or subtracting 1, one that does not fit refused (red), a bidirectional bus released by Z.
  docs/UI-GUIDELINES.md states it; test/sim-panel.test.js, test/ui/try-panel-inputs.test.js (English and Portuguese).
