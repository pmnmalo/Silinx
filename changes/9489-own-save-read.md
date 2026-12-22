In short:

- **Live sharing:** a line an editor writes while the owner's page saves the same file, or a drawing's part an editor
  moves, is no longer lost when the project's folder is read again at that moment.

In detail:

- **A save of the owner's and a read of the folder at once (#9489):** the read, which could have the save's older text,
  was put into the shared document over an editor's change, and the owner's next save wrote it on the disk. The queue of
  the editors' changes (`core/collab-files.js` `editQueue`) now knows the owner's saves (`own()`): no read is published
  while one is on its way, nor one begun before its end; the folder is read again after it. The same for an editor's
  change of a drawing, taken back when it changed no HDL (a state moved).
