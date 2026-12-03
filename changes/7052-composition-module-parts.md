In short:

- **Palette blocks on the bench by their names:** a schematic's counter, adder or comparator shows in the Circuit
  editor's Project modules as the Design pane names it (CNT2, ADD4, COMP4), and the levels it is built of (INC2, HA) can
  be placed on the bench too.

In detail:

- **A schematic's palette blocks and their levels as parts (#7052):** in the Parts panel's Project modules, a block of a
  project schematic is named by its symbol (traffic-circuit's crossing_cnt is CNT2), and what is placed is still its
  module. Its composition's levels below it (INC2, HA) are parts of their own: their HDL is generated from the
  composition and written into the circuit's HDL, renamed for the circuit as its ICs' entities are (`<circuit>_ha`),
  Try it runs them, and Check Circuit checks them (`core/circuit-modules.js`, `core/circuit-hdl.js`,
  `core/circuit-live-model.js` levelRunner). The MCP's `circuit_parts` says the same, a block's symbol and a level's
  symbol, and the Part info in English and Portuguese. A live model's ports are now matched in any case.
