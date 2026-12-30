In short:

- **Undo of a device's language takes its drawings with it:** the language changed in a device's Properties is one command, Change Language, whose Undo puts back both the
  bench and the files made from the device's drawings. Before, Undo changed the bench alone.
- **A language's change cut short is put right** at the project's next opening, and the console says so.

In detail:

- **A device's language as one noted change (#11714):** the bench and the drawings' files, a lone device's or one of several's, an FPGA's or a microcontroller's, are written as one
  change, noted first; the MCP server's `edit_circuit` too when the language is all it sets. The bench's own edits made before it stay undoable after its Undo, and sources
  written by hand are never touched. In a project shared live it stays an edit of the bench, as before.
