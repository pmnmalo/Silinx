In short:

- A board placed on a Circuit project's bench (the project made a single device, its files moved into the device's
  folder) is one step of Undo now: one Undo puts the circuit back as it was, with no "Changed since" question.

In detail:

- **The bench's change of what the project is, one command (#7536):** the bench's save that makes a circuit a single
  device (or a single device a multi-device project) wrote the bench outside any command and applied its plan (the files
  moved, silinx.json, the constraints) after it, unrecorded: Undo then took back the step before (`Undo: Add Source`),
  asked whether to lose "changes" the conversion had made, and left the project half converted. The bench's write and
  its plan now run as one command, `Make Single Device` (`Make Multi-Device Project`), whose Undo puts back the bench,
  the files and the project's description, and whose Redo makes it again; a version of the project is kept before it,
  as Change Mode's was (before-mode). The MCP's `edit_circuit` keeps that version too when a board it places changes what
  the project is, so `versions restore` takes it back. Tests: the UI test bench-shape (a board placed on a circuit's
  bench, then Undo and Redo), which fails before; mcp-design-only (the version kept, restored).
