In short:

- **The open bench follows Design Properties:** another board, no board or another device shows on the open bench at once
  (the new board, or the device's chip), no longer only once the bench is opened again.

In detail:

- **The bench opened again after Design Properties (#6896):** Design Properties wrote the bench's new board or chip
  (#6838) but an open bench tab kept the old one, the page's own writes not reloaded. The bench's tab is now closed and
  opened again from its file, as Undo / Redo do with the files they restore (web/js/app.js reopenFiles, used by both;
  web/js/wizards.js projectProperties). The MCP's set_design_properties already reached an open page through its file
  watch. Tests: UI bench-every-mode (the open bench's chip, then its Nexys2; fails on the old code).
