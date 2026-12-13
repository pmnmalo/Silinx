In short:

- **Part Info**: a circuit part's datasheet, as Symbol Info is a symbol's: its pins and their functions, a gate IC's truth
  table, its supply and electrical notes, a board's chip and its wiring, its datasheets. A right-click on a part, or on its
  row of the Parts panel.

In detail:

- **Part Info (#8289):** `core/part-datasheet.js` makes a circuit part's datasheet from its description and its Part info
  (`core/circuit-part-info.js`): what it is, its package, its pins (each one's direction and function), its function (a
  gate IC's logic and its first gate's truth table), its supply and electrical notes (its logic family's typical levels),
  a board's chip with Show inside's wiring, its datasheets where its data has them. The Circuit editor's part menu (a
  read-only one's too) and the Parts panel's rows (a right-click, a part package's ⋮ menu) open it in a dialog,
  `web/js/part-info.js`, loaded only then; the MCP's `part_info` gives the same, by a part's type or a circuit's part's
  label. Translated into Portuguese.
