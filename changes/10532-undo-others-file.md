In short:

- **Undo keeps the sources others add meanwhile:** a source that the MCP server or another tab added while a command was
  still running stays in the project when that command is undone.

In detail:

- **Undo and another writer's source (#10532):** the project's history held every change of the list of files between a
  command's start and its end to be the command's own, so that Undo took off the project a source added by another writer
  meanwhile (its file stayed in the folder). Now only the paths the command itself wrote, renamed, deleted, added or
  dropped are its own; a command that has the server do it (a KiCad import, a pull) is as before.
