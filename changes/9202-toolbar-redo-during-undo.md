In short:

- **The toolbar's Redo at once after Undo:** a Redo clicked right after an Undo of a project command (Remove from
  Project, Rename…) redoes it, no longer lost while the Undo still reloads the project.

In detail:

- **The toolbar's Undo / Redo follow the project's history as it changes (#9202):** the history's `changed` hook
  refreshes the toolbar, so Redo is enabled as soon as an Undo moves its step to the redo stack, while that Undo
  still writes its files and reloads the project, as Ctrl+Y and Edit ▸ Redo already were; a click then waits for the
  Undo and redoes. Before, the button stayed disabled until the Undo ended and a click in between was lost (an Undo
  clicked while its command was still ending: the release v16.0.2's CI, `test/ui/projects.test.js`).
