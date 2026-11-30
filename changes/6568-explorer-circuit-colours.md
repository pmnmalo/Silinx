In short:

- Circuits: the Explorer 16/32 is drawn in its colours in the Circuit editor, as the System Emulator draws it, not black.

In detail:

- **The Explorer 16/32's colours in a circuit (#6568):** its drawing (web/js/emulator-explorer.js) takes its colours
  from CSS variables that only the System Emulator defined (`.sys-emu`); the circuits' drawing of it
  (`.circ-board-art`, web/js/circuit-draw-board.js) has them too (web/css/system-editor.css), the same in every theme.
  Tests: UI circuit-board-look (its PCB, edge, silkscreen and LCD in light and dark; failing before).
