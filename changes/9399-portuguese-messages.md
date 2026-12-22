In short:

- **In Portuguese, the wizards' summary pages** and many messages that were still in English are translated.

In detail:

- **The interface in Portuguese (#9399):** the last page of every wizard (New Project, state diagram, ASM chart, Petri net,
  circuit, module, schematic, Boolean algebra, test bench, Block Memory, Clocking, XADC) was in English, as were messages made
  from pieces: Configure Target Device's, the test bench wizard's hints, a real board's serial terminal, Run to Cursor, the call
  stack, a file changed on disk, what is generated from a drawing… Some were half translated ("Simular a Bancada: the project
  has no device on its bench").
- **One word for the browser** in Portuguese, "navegador": some twenty messages said "browser".
- **A test finds them** (`test/web-i18n-made.test.js`): it reads the templates, the joined strings and the choices, which the
  scan of plain strings did not, and refuses an English word left in a translation.
