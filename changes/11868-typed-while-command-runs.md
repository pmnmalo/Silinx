In short:

- **What a command changes in a source while you type in it is no longer lost:** the two are joined in the editor, and Silinx asks which
  version to keep only when both changed the same place.

In detail:

- **A source edited while a command, its Undo or its Redo writes it is joined with what was written (#11868):** the command's lines go into the
  editor, one step of its Undo, the cursor and the view as they were, and the console says it; *File Changed on Disk* asks when the two
  changed the same lines or lines that touch. Before, the source's next save wrote over the command's change with no message.
- **A source's autosave and its Ctrl+S wait for the end of a command, an Undo or a Redo that runs (#11868)**, 30 s at most; the tab shows the source as
  not saved until then.
