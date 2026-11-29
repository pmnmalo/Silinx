In detail:

- **The ISE style layout's code removed (#6334):** what only the ISE style interface's layout (no `data-layout="tasks"`)
  reached goes, the Silinx interface's side kept: Add Copy of Source… (the device row's and the Zynq PS row's [Import], the
  device's menu, the Design pane's and the Project menu's item: Import Source… alone) and its Association field; the
  module's menu's Create Test Bench (Wizard)…; the Simulation view's own tree (its Behavioral row, its roots, no Set as
  Top Module there) and the Implementation view's flow files under the top module (`web/js/flow-files-tree.js`); the
  Processes' Generate Post-… Simulation Model actions; showInSim's row click; the shared project's box and the Split
  button in the toolbar; the drawer kept open by the shown page's tab; the print view's `ise` default (`silinx`); the
  MCP parity table's Add Copy of Source… entry; the translation of `Association:`; the hint of an unknown
  entity or module names Import Source… (core/hints.js, in Portuguese too). Kept for another interface: the
  registry (`INTERFACES`, `applyPrefs`, `data-ui`, `data-layout`) and its hooks (tasks.js `on()`, split-view's `tasks()`,
  isim's `tasksSide`, tasks-prog's watch, the narrow screen's drawer, `asDrawer`). Tests: `test/silinx.test.js` (the
  scripts read `data-ui` and `data-layout` in the hooks only; Import Source…; no Create Test Bench (Wizard)… in the
  module's menu), `test/web-narrow.test.js`, `test/print.test.js`.
