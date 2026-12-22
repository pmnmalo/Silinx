In short:

- **Live sharing:** an editor of a project shared live deletes only the files its owner shares; when a deletion is undone,
  the owner is told.

In detail:

- **Only a shared file is deleted by an editor (#9515).** The owner's side did not check, before it deleted a file for an
  editor, that the file is one the owner shares: that check was missing, and is made now, in the page and in
  `share_project`. Another file of the project's folder stays where it is, and the owner is told, in the console or
  `share_project`'s status.
