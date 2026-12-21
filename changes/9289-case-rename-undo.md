In short:

- **Undo and Redo of a rename that changes only the case** (`rtl` to `RTL`) keep the files: Redo deleted them.

In detail:

- **A rename undone by renaming back (#9289):** the project's Undo and Redo rename a file or a folder back and again,
  instead of writing its files again from their text and removing the others: a change of case alone no longer deletes
  the files on a disk that takes both names for one (macOS, Windows, the browser edition), `silinx.json` and the disk
  keep the same spelling, and a renamed folder's pictures, firmware and Latin-1 sources keep their bytes. A file that
  an Undo or a Redo removes goes to the workspace's `.trash`.
