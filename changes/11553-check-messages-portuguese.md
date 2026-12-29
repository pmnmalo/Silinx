In short:

- **The checks of schematics and ASM charts speak Portuguese:** with the interface in Portuguese, their errors and warnings
  are in Portuguese too. So are a truth table's name errors, and the reason a condition of a state diagram or a Petri net is
  refused.

In detail:

- **Every message of a drawing's check has its Portuguese (#11553)**: Check Schematic's and those of a Try it it refuses, an ASM
  chart's Validate, a truth table's names. A state diagram's transition and a Petri net's guard said in English what was wrong
  with their operands (`cannot negate a boolean`), and no longer do. A schematic's lines in the console and its entries of the
  Errors and Warnings tabs change with the language.
- **A new message with no Portuguese fails the tests (#11553)**: `test/check-messages-pt.test.js` reads the checks' messages from
  the code. The translations (`web/js/i18n-checks.js`) load after start-up.
