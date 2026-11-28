In short:

- **Set as Top Module after a new test bench:** in the Silinx interface a module's menu kept no *Set as Top Module*
  once a test bench was made (New Source ▸ Test Bench); it has it again.

In detail:

- **Set as Top Module in the Tasks layout's one tree (#6161):** `topMenuItem` (`web/js/design.js`) leaves the item out
  in the Simulation view only where there is one (the ISE style's), not in the Silinx interface's one design tree,
  whatever view a test bench made left; the module's, the drawings', the truth table's and the register map's menus
  (`test/ui/top-menu-sim-view.test.js`). The UI tests that failed on `main` updated: `flow-files` (a memory image's
  own icon, MEM, #6126), the usability `project-lifecycle` (no constraints file in New Source since #5873; a row's
  Remove… since #5897; the removal's question with its second button, #5720).
