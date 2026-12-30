In short:

- **Redo of Change… no longer brings the old board's firmware back:** the Undo or the Redo of a command that renames a folder and deletes or makes a file in it now
  leaves the project exactly as it was on that side.

In detail:

- **A folder renamed and a file of it deleted, or made, in one command (#11784):** its Undo and its Redo rename the folder whole only when the side they go to has each of
  its files; otherwise file by file, and the file that side does not have is removed.
