In short:

- **Live sharing:** an editor's change of a drawing (a state diagram, the bench…) no longer takes back what a Git pull, or
  another program, changed in the same drawing at the same time.

In detail:

- **An editor's change of a drawing over another program's (#9532):** the owner's side wrote the shared drawing without
  reading its file, so a change just made on the disk was lost, unsaid. It reads the file first now, and merges the two by
  the drawing's objects; where both changed the same field, the disk's drawing stays, the editor's is kept whole in
  `<name>.late.<ext>`, and it is said. A read of the folder that ends just before the write no longer puts the disk's
  drawing over the editor's change. `share_project` does the same.
