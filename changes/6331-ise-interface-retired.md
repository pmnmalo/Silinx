In short:

- The ISE-style interface is retired: Silinx opens in the Silinx interface. A preference saved for the ISE-style one
  opens the Silinx one, and the console says so once.

In detail:

- **The ISE style interface retired (#6331):** `INTERFACES` (`web/js/silinx.js`) holds the Silinx interface only; a
  preference saved as `ise` (or `classic`, its id before #2451) is migrated to `silinx` on load
  (`RETIRED_INTERFACES`, `migrateInterface`), and the Console says once, in the interface's language, "The ISE style
  interface is retired: Silinx opens in the Silinx interface." (`web/index.html`'s early script shows the Silinx
  interface before the first paint and leaves the migration to `silinx.js`). View ▸ Interface and the header's
  Settings ▸ Interface are shown only with two interfaces or more. The registry stays for another interface: its id in
  `INTERFACES`, its name in `INTERFACE_NAMES`, its style sheet under `html[data-ui="<id>"]`, its layout in
  `applyPrefs`, a value of CI's ui matrix. The UI tests: `SILINX_UI_INTERFACE=ise` or `classic` runs the Silinx
  interface, with a warning (`test/ui/interface.js`); CI's `ui` jobs run the Silinx interface in five parts (ten jobs
  before), the weekly usability run in English and Portuguese; the interface parity test compares the interfaces of
  `UI_INTERFACES` (none to compare now) and runs every command of the command search. The rules (CLAUDE.md,
  ONBOARDING.md, docs/UI-GUIDELINES.md, the pull request template): a UI test passes in every interface. Tests:
  silinx, tasks (the early script), ui-interface, interface-ids, docs, ci-workflow; UI silinx, tasks, interface-parity;
  UI emu-board-size, program, standalone (the development edition's own theme), sim-wcfg, tasks-side-resize (their parts
  in the ISE style interface removed); UI interface-names (the interfaces' names in their menus) removed: no menu.
  The Xilinx ISE toolchain (XST, iMPACT, the ISE flow) is unchanged. The ISE style interface's style sheets and code,
  and the tests' branches for it, are removed in the next changes (#6332 to #6335).
