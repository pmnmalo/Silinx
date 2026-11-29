In detail:

- **The Add Shield UI test after #6158 (#6223):** `test/ui/processor-shield.test.js` still expected the shield's circuit
  twice in the Design pane (its module's row and a file row `shield.circ.json`); it now expects it as one row.
