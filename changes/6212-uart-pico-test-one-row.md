In detail:

- **The uart-pico UI test after #6158 (#6212):** `test/ui/processor-examples.test.js` still expected the shield's
  circuit twice in the Design pane (its module's row and a file row `shield.circ.json`); it now asserts the rows exactly,
  the circuit one row.
