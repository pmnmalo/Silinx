In short:

- **Portuguese: a few console lines no longer half in English:** a version kept already, Try it's messages, a library's
  parts already in the project, Emulation Properties.

In detail:

- **Portuguese patterns a catch-all hid (#6273):** `t()` takes the first pattern that matches, and a module kept later has
  its patterns first, so a general one hid specific ones: "Versão 3 de top.vhd has it already: no version guardada.",
  "Experimentar: the design has no top module (give top).", "parts/7400: the project has it already. Substituí-lo?",
  "Propriedades da emulação: Emulate System runs…". The specific patterns are first in their module, or translate the
  part the general one leaves to `t()`; five that never ran (duplicates) are gone. `test/web-i18n.test.js`: every pattern
  reached by a sample of its own (test/regex-sample.mjs), and those lines translated whole.
