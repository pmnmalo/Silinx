In detail:

- **The UI tests that forced the ISE style interface (#6336):** before its retirement (#6331), the tests that opened the
  app in the ISE style interface (the harness's `ui: 'ise'`) or switched to it test in the Silinx interface what it has
  too (its tasks, Implement's Files tab, the offer of Simulate Post-… Model to generate its model, Process Properties
  from Implement, File ▸ Open Workspace Folder…), and the parts the ISE style interface alone had (its toolbars and
  title bars as before, its Implementation view's tree, its View selector, its Processes panel's contrasts) are removed;
  the loops over both interfaces go over `UI_INTERFACES`. No change of the app. Tests: UI editing, dialogs-alike,
  flow-files, fpgaview, hierarchy, hints, long-press, projects, open-toolchain, sim-emu, standalone, toolbars, tasks,
  tasks-no-top, tasks-sim, tasks-emu-procs, task-hierarchy, program, collab.
