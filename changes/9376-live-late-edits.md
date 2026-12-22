In short:

- **What an editor of a shared project writes while offline is no longer lost when you rename the file meanwhile:** it
  goes into the renamed file. If you deleted the file, or both of you changed the same lines, it is kept in a file of its
  own, and the console says so.

In detail:

- **An editor's change that comes after its file is gone (#9376):** a file of the shared document is a text under its
  path, so a change made in it offline, or still on its way, was dropped without a word once the owner, another editor or
  a program had renamed or deleted the file. The owner now keeps the document as it was before each removal for 10
  minutes (`core/collab-late.js`) and merges the change into the renamed file: a text by its lines, a drawing by its
  objects' fields; a change received but not yet on the disk as well. With no such file, or the same part changed by both,
  the editor's version is kept in `<name>.late.<ext>`, a warning naming it; one that comes too late is said. It works for
  the page's shares, a page loaded again included, and for `share_project`.
