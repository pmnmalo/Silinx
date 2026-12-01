In short:

- The System editor is gone: a System project's System is its bench, edited in the Circuit editor (its boards'
  Properties, its cables), checked by Check Bench and run by Simulate Bench and Emulate Bench. A System document that
  could not be moved onto a bench opens as a text file, and the console says why.

In detail:

- **The System editor removed (#6678, step 4 of #6590, the bench-only design #6431):** web/js/system-editor.js,
  system-side.js, system-draw.js, and system-wiring.js are deleted (system-folders-ui.js keeps only
  the bench save's `moveNodeFolders`), with system-open.js's
  `openSystem` and `systemContextMenu` (system-open.js keeps Check Bench, the simulation's mount and the run's
  preparation). The Design pane's System row's menu is design-system.js's own; View/Edit Bench opens the bench; a node's
  constraints, Set as Top Module and Build open the bench again on what they wrote (web/js/system-doc-open.js); Simulate
  Bench reads the System as saved. A `.sys.json` still a System document (its project's migration refused: not trusted,
  a board with no bench part, a bench elsewhere) opens in the text editor, the console's warning saying why
  (web/js/system-doc-note.js: the migration's reason), in Portuguese too; its Design row opens it. The editor's CSS
  rules, its Portuguese labels and the docs' screenshot of its Wiring view go with it; docs/SYSTEMS.md says what
  replaces each part. The UI tests that used the editor go through the bench (system-new-project, system-top,
  cross-origin, system-node-constraints, design-system-groups, view-trees); system-editor.test.js and the tests of a node
  renamed or removed in the editor are removed (on the bench: #6683); system-doc-file is new.
