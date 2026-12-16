In short:

- **Find in Project as every document:** no title inside it, its counts in its status line, an invalid regular
  expression said in the console, and Replace All undone by Edit ▸ Undo, as by its message's Undo instead of an Undo
  Replace button.

In detail:

- **Find in Project (#8602):** its page no longer repeats its tab's name as a title; the number of results is in its
  status line, its last line, not above the results; an invalid regular expression is an ERROR line of the console,
  not a line of the page; Replace All and a result's Replace are a command of the project's history, "Replace in
  Project", put back by Edit ▸ Undo, as by the toast's Undo, so the page's Undo Replace button is gone; a result's
  Replace on a file changed since the search (an Undo's) searches again and replaces nothing (docs/UI-GUIDELINES.md).
