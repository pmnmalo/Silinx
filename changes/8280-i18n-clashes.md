In short:

- In Portuguese, five labels that two editors translated two ways say one thing everywhere: Para (a transition's and a
  timing path's To), ⟲ Reiniciar, Portas, nenhum and Firmware; Try it of a Petri net or a circuit with no inputs or no
  outputs says Sem entradas / Sem saídas.

In detail:

- **One translation per label (#8280):** the five labels two dictionaries translated two ways (the earlier one won
  everywhere, the other's place showed the wrong word) each have one meaning: 'To' is Para (i18n-fpga's Até removed: a
  timing path's end is its destination, as a transition's), '⟲ Reset' is ⟲ Reiniciar (the Petri net's untranslated
  ⟲ Reset removed), 'Ports' is Portas (the graded exercises' Portos removed, and their Ports from the Top is Portas do
  Topo), 'Firmware' is Firmware (the System's Programa (firmware) and its `Firmware: x` pattern removed, as the circuit
  editor's Firmware and Firmware Python), and 'none' is nenhum (the schematic's counter Reset option, the Petri net's
  invariants and deadlocks). Where 'none' stood for no inputs or no outputs (feminine in Portuguese), Try it's row of a
  Petri net or a circuit says No inputs / No outputs instead (Sem entradas / Sem saídas). `test/web-i18n.test.js`'s list
  of known clashes is gone: any label translated two ways fails it. The dictionaries are smaller (five entries and a
  pattern out, two in), within the start-up bundle's 3650 KiB budget. Tests: web-i18n; the UI tests petri (a net with no
  inputs and no outputs; the invariants' nenhum), try-panel (an empty circuit), exercise, system-esp32, system-pico,
  system-implement-tree; i18n-templates (`Firmware: …` the same in both languages).
