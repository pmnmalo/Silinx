In short:

- **A circuit's ICs in the Design pane:** every IC of a circuit is an instance of the hierarchy, `U1 : SN74LS04`, and
  every virtual chip `U5 : helper`, on the bench's row (a Circuit project's row too) and under a circuit module's row;
  an IC double-clicked opens its circuit with the part selected.

In detail:

- **A circuit's chips as instances (#8223):** the bench's ICs (the 74 and 4000 series, the library's other ICs) and its
  virtual chips on its row, in the natural order of their instances, then its modules no chip uses, their names alone,
  a Circuit project's too (its chips were none of its rows); a circuit module's chips under its row, from its drawing,
  where its HDL's part modules were none (#4216); an IC's row a leaf, its tip what the chip is, double-clicked or its
  menu's Open opening its circuit in the Circuit editor, the part selected, in view, its Properties shown
  (`core/circuit-rows.js`, `web/js/design-ics.js`). The MCP's `project_info` lists them in `instances` (`{ kind: 'ic',
  instance, chip, type }`), a Circuit project's instances now too, its modules no chip uses `{ kind: 'module' }`.
