In short:

- **Live sharing:** an editor's change that arrives while a Git pull, or another program, changes the same file no longer
  takes that change back.

In detail:

- **An editor's change over another program's (#9516):** the owner's side wrote the shared text of the file whole,
  without the change just made on the disk when it had not read it yet. It reads the file first now, and merges the two
  by their lines; where both changed the same lines, the disk's text stays, the editor's is kept in
  `<name>.late.<ext>`, and it is said. An editor's rename of a file keeps the other program's change too. After Load from
  Disk, an editor's line that came while the file was read is in the documents as on the disk. `share_project` does the same.
