In detail:

- **`Idle` passes the loops that count too (#10589):** `src/steady.js` reads a turn's instructions (A32: LDR and STR of a word, ADD,
  SUB, RSB, MOV, MOVW, CMP, NOP, B, each with its condition) on values that move by a constant at each turn, and says how many turns
  go the same way.
