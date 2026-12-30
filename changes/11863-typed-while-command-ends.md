In short:

- **What you type while a command, an Undo or a Redo is ending is no longer lost:** Silinx asks which version of the file to keep.

In detail:

- **A document edited while a command that wrote its file ends, or while its Undo or Redo writes it, keeps the edit (#11863):** *File Changed on
  Disk* asks which version to keep, as for another program's change. Before, what was typed in a source was taken back with no message,
  and the bench or a drawing asked whether to close it and lose the changes, or lost them with no message.
