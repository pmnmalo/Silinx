In short:

- **The Cable tool after an Undo:** an interface that Undo has just taken off a board is no longer offered.

In detail:

- **The Cable tool reads a board's interfaces from the bench as it is drawn (Fixes #11102):** an interface added and saved, then taken off by Undo, stayed in the
  tool's menu until the bench was saved again, and a board with none left was not refused. The MCP's `edit_circuit` reads them the same way.
