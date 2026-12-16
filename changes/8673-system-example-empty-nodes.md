In detail:

- **`test/system-example.test.js` after #8617 (#8673):** every node asked by `null`, and `try_nodes: []` and
  `simulation: { nodes: [] }` asserted refused with the dialogs' message, as `set_process_properties` does since #8617.
