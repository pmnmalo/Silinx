In short:

- **A bench changed while its project is still opening is saved:** Silinx, which moves an older bench's pins into the
  constraints file at that moment, took its own change for another program's and refused the save.

In detail:

- **The open bench follows the pins' move out of it (#10155):** as a project of before opens, its FPGAs' pins go from the
  bench into their constraints files; the bench's document, open already, now takes that change in place, its edits not
  saved yet and its Undo kept, and its next save is written. It was refused, "changed meanwhile (by another window, tab or
  tool)", and lost if the page was left. A change of another program is still found and not written over.
