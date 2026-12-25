In short:

- **Drawings named in capitals:** a drawing copied into a project as `X.FSM.JSON` has its row in the Design pane, its HDL file and
  its editor, as `x.fsm.json`.

In detail:

- **A drawing's file is known in any case, by one rule (#10707):** the commands and the MCP server took `X.FSM.JSON` for a drawing, the
  page did not: no row, no HDL, nothing said, and it opened as text. The page uses `core/drawing-kinds.js` too.
