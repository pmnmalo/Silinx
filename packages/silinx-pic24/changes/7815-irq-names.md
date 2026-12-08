In detail:

- **The interrupts' names by IRQ number (#7815):** `gb610-names.js` exports `IRQ_NAMES` (IRQ 3 → `T1`, the prefix of
  `T1IF`, `T1IE`, `T1IP`), which `@silinx/xc16`'s header generator reads for its bit-field structs. No change of
  behaviour.
