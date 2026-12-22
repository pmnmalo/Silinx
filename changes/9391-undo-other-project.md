In short:

- **Undo, then another project opened at once** no longer opens the first project's bench inside the second.

In detail:

- **An Undo still reopening its documents when another project is opened (#9391):** the bench of the project left could be
  opened again in the new one, and the next command there saved it over the new project's own; an Undo ending later closed
  the new project's document of the same path, its unsaved edits lost. A document of the project left is now never open in
  the next one, and an Undo or a Redo touches the documents of its own project only; so do Restore a version, Merge
  Contribution, a Git pull, Rename Signal and the reload of files changed on the disk.
