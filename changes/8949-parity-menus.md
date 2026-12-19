In detail:

- **The MCP parity guard walks the editors' right-click menus and the toolbars it missed (#8949):** a new UI test,
  `test/ui/mcp-parity-menus.test.js`, opens a schematic symbol's menu, a truth table's input and output columns, SSim's
  objects, names, waves and instances, an I/O Pin Planning pin, the bench's Cable on a board, and the toolbars of the
  register map, the Symbol Editor, I/O Pin Planning and the FPGA View. Each item is listed in
  `core/mcp-parity-surfaces.js` with its tool (for example `rename_signal` for a column's Rename, `simulate` for SSim's
  forces and waves, `regression`, `pin_planning`, `related_view` for the map's Header, `edit_symbol` for the pins'
  order) or with the reason it has none (the view's or the editor's own editing). No item was missing a tool. The
  walk's helpers are shared with `test/ui/mcp-parity-surfaces.test.js` in `test/ui/parity-walk.js`.
