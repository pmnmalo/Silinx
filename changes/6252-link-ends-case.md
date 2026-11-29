In detail:

- **A System's link ends in any case (#6252):** Check System found a link's node and interface in any case, Simulate and
  Emulate only as written, so `UNO.SERIAL` passed the check and failed the run ("an end unknown"). Reading a System
  document (`normalizeSystem`) now spells each end as its node and interface are named; an end of no node stays as
  written, for the check to name. `test/system-doc.test.js`: the uart-avr example with its ends upper-cased, its check,
  plan and saved text the example's.
