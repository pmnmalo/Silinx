In short:

- **Implement in… is one step of Undo:** the chip and its wires come back to the bench, the module's files and the constraints file as they were. Before, Undo did nothing.

In detail:

- **Implement in… as a command (#11718):** one Undo and one Redo of the project. The question of a module still used comes before it: cancelled, it leaves no step. A file changed since is asked
  about before Undo writes over it.
