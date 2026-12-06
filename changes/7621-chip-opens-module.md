In short:

- In the Circuit editor, double-clicking a chip that is one of the project's modules opens that module, its drawing or
  else its HDL file, and selects its row in the Design pane.

In detail:

- **A module's chip double-clicked opens its module (#7621, the maintainer's):** a virtual chip of the bench (U2 : bool, a
  project module's instance) double-clicked in the Circuit editor opens its module as its row's double click does (its
  drawing, else its HDL file: web/js/design.js openModuleSource) and selects its row in the Design pane
  (web/js/module-open.js; the editor's part interactions, web/js/circuit-part-menu.js, on its second press: the editor
  draws the part again on the first). A catalogue IC's (74xx) double click is unchanged, and while trying the circuit
  nothing is opened. Tests: the UI test chip-open (new).
