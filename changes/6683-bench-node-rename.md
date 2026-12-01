In short:

- **A board's node renamed on the bench:** a board part's Properties in the Circuit editor have its node's id, as the
  System editor's had: renamed, its folder, its files' paths and its cables follow when the bench is saved.

In detail:

- **A bench board part's node renamed in its Properties (#6683):** on a System project's bench, a board part's
  Properties have its node's Id field (its part's label). A rename is core/bench-node.js renameNode, the System editor's
  checks and words (an identifier, one not used already: a refusal in the console), an edit of the editor (Undo, Redo):
  its firmware, constraints, PS program and map paths and its cables' ends follow. When the bench is saved, the renamed
  nodes' folders are moved first, as the System editor's save did (web/js/circuit-node-rename.js, web/js/system-folders-ui.js
  moveNodeFolders: one that cannot be moved, the bench not written and said), and the console says so ("Folder uno
  renamed to avr.", "bench/bench.circ.json: its boards and cables follow uno → avr"). Portuguese.
