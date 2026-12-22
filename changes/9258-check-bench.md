In short:

- **Check Bench** says a board that joins nothing, checks the bench as it is on the screen, and lists its warnings in the
  Warnings tab.

In detail:

- **Check Bench says a board of the bench that joins nothing (#9258):** a board no cable, wire nor part reaches is a
  warning, `uno joins nothing: no link reaches it` (every board of a bench was counted as joined), the MCP's
  `check_drawing` too; the bench's only device is not said to.
- **Check Bench right after an edit (#9259):** the open documents are saved first, so it checks the bench as it is shown,
  not the older file on disk.
- **Check Bench's messages in the Errors and Warnings tabs (#9260):** they are listed there until it runs again, and the
  bench editor's own warnings stay beside them (they were emptied); a device both say joins nothing is listed once. They are
  in the interface's language where they have a translation.
