In short:

- **Browser edition:** a new project never gets the versions of a renamed or deleted one that had its name.

In detail:

- **A project's versions no longer pass to the next project of its name (#10557):** in the browser edition, when the
  versions' storage refused the change (full, blocked), Rename Project left the versions under the old name and Delete
  Project left them there too, with nothing said, and the next project of that name got them. The versions are now a
  key's, which a rename gives to the new name with nothing to copy, and which a deleted project's name loses. Versions the
  storage still refuses to delete are said in the console, with why.
