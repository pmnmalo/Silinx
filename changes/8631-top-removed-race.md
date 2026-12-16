In detail:

- **top-removed's UI test, Edit ▸ Undo Remove after I/O Pin Planning (#8631):** the test waits for I/O Pin Planning's
  command to end before it opens Edit: while the command finishes (it reads the project back), Edit offers its Undo.
