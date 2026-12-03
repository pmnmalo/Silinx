In detail:

- **A chip part's package read within bounds (#6974):** `core/circuit-parts.js` `packageForm` takes a package's name of 24
  characters at most and 1 to 4096 pins, and reads its count in a time that grows with the name's length; a drawing's part
  type past them names no chip.
