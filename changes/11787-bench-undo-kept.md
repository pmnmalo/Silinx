In short:

- **The bench keeps its Undo:** after you change, delete, rename or place a device, set a top module, or move or remove a module, Undo
  takes back the command and then the edits you had made on the bench before it, one at a time. Closing the bench's tab and opening
  it again keeps them too.

In detail:

- **The bench's own Undo steps are no longer lost when a command closes the bench and opens it again (#11787).** They are kept in the
  page's memory with the circuit they left, and come back when the file opens on that same circuit: after the command's Undo or Redo,
  or when its tab is closed and opened again. They are dropped when another program, the MCP or another tab changes the file, and
  when the project is closed. A project followed or shared live has the shared Undo, as before. The project's other digital circuits
  are the same.
- **On the bench, Undo and Redo follow the order in which things were made (#11787).** Redo could make a command again before the
  edits that came before it, and Undo did nothing once the bench had no step left, though the project had an older command to take back.
- **An edit undone back to what a command wrote leaves the file as the command wrote it (#11787)**, so that the command's own Undo no
  longer asks about a file changed since.
- **Renaming a project's only device in its Properties on the bench can be undone (#11787):** it is the command Rename Device. Before, it left
  no step to undo.
