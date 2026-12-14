In short:

- **Guided labs and exercises:** their toolbars look as the editors' (flat buttons on one row), no longer as plain
  browser buttons.

In detail:

- **A lab's, an exercise's and a class's results' toolbars styled as the editors' (#8348):** their pages
  (`web/js/lab-view.js`, `exercise-view.js`, `grade-results-view.js`) are `asm-editor` pages, which the toolbars' styles
  are scoped to; Ctrl+Z on them still undoes the project's last command. A UI test compares their buttons' look with the
  Circuit editor's.
