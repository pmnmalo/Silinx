In short:

- **Part Info**: a flip-flop's, a counter's or a shift register's function table, as its datasheet gives it.

In detail:

- **The sequential ICs' function tables (#8304):** `core/ic-tables.js` (`-ff.js`, `-counters.js`, `-registers.js`) holds the
  datasheet function table of each of the 71 sequential ICs (its inputs' levels and edges; its outputs' levels, held,
  toggled, data copied, count up or down, shift right or left, off; notes), each row checked against the IC's own model by
  simulation (`test/ic-table-model.js`, `test/ic-tables.test.js`). Part Info and the MCP's `part_info` show it, translated.
