In detail:

- **The hidden menu bar removed (#6411):** the ISE style interface's menu bar, hidden in the Silinx interface since
  #1321, is gone from the page (`#menubar`), with its build (ui.js `menuBar`, its keyboard: F10 or Alt alone, ← → between
  its menus), its style rules and the `Main menu` translation; the header's toolbar and task switch are placed before
  its search and Settings, as they were shown. The menus' definitions stay (`S.menus`: the command palette, the header's
  Settings, the MCP's parity and the tests' `page.menu`); the MCP parity table's View ▸ Interface entries go (no
  Interface menu with one interface). Tests: silinx (no menu bar in the page, the scripts or the style sheets).
