In detail:

- **The hierarchy UI test's console check looks for the word "base" alone (#7031):** it refused any console text
  matching `base`, meant for a message about a drawing's base, and since #6940 the welcome's toolchain line says "a bit
  database", so the three "Design pane (#207, #220)" tests of the examples failed. The pattern is `\bbase\b`; the
  welcome is unchanged. Tests: UI hierarchy (fails on the old code).
