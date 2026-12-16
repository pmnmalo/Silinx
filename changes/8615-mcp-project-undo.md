In detail:

- **Edit ▸ Undo / Redo of a project command in the MCP parity map (#8615):** its own entry, no longer folded into the
  editor's Undo: an exception, the project's history being the page's (`web/js/history.js`: the commands this page ran,
  kept for its user, lost when another project opens); an assistant goes back with `versions restore`. The menu bar's
  parity UI test runs a project command and walks Edit's Undo and Redo of it.
