In detail:

- **The nightly's UI tests of the Design pane and the Circuit editor's parts follow the bench (#6968):** the Design
  pane's device row is named by its board's short name since #6903 (`test/ui/design-primitives.test.js` finds it so),
  and the Parts panel lists the project's modules first, each a part (`test/ui/circuit-parts.test.js`). The unit tests
  of #6969 to #6971's DE10-Lite and Vivado-alone cases already pass on `main` (fixed by #6906's phase 1).
