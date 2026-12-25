In detail:

- **One table of the drawings' kinds (#10703):** `core/drawing-kinds.js` has a row for each kind (schematic, ASM chart, state
  diagram, truth table, Boolean function, Petri net, circuit, register map), and the patterns written by hand in
  `core/`, `web/js/` and `server/` are made from it (what is left on purpose is listed, with its reason). A test refuses a new list written by hand. Nothing changes in use.
