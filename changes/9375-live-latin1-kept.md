In short:

- **A source in Latin-1 keeps its accents in a project an assistant shares live:** the others see them, and an editor's
  change no longer replaces them on your disk.

In detail:

- **A Latin-1 source shared by `share_project` (#9375):** read as UTF-8, each accent became the replacement character,
  written so on the owner's disk at an editor's first edit. It is read as the project's other readers do
  (`core/file-bytes.js`) and written in the encoding it has; a character Latin-1 does not have makes it UTF-8, its
  accents kept, a warning of `share_project`'s status.
