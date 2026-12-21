In short:

- **A drawing, a symbol or the constraints changed by another program just before Silinx saves them** are no longer
  overwritten: Silinx asks which version to keep.

In detail:

- **The saves of drawings, symbols, exercises and I/O Pin Planning written over the text they had only (#9329):** they
  were sent with no precondition, so a change made outside that the page was not told of yet was replaced, unasked. They
  now go through a text editor's save (#9328): the file found changed or deleted is not written and "File Changed on
  Disk" asks, the editor's version or the disk's, whole. A drawing told changed with the text it last read or wrote is no
  longer opened again nor asked about, whatever its kind (a circuit's only, #6707). I/O Pin Planning's Check no longer
  goes on when its first save is refused.
