In short:

- A module can move between the devices, the bench and the Library, both ways: **Move to ▸** in its row's menu, or its row
  dragged onto the place's row. When its device still uses it, Silinx asks first: leave a copy there, or move it to the
  Library. One Undo puts it back.

In detail:

- **Move to ▸ (#7603, the maintainer's):** a module's row in the Design pane has Move to ▸ the project's other places, each
  device and the bench (beside Move to Library), and its row dragged onto a device's, the bench's or the Library's row
  moves it there (a menu when the drop has its own meaning there too: a chip on the bench, a Library module listed by a
  device). Its HDL file, drawing, symbol and `tb_` test benches move into the place's folder, the drawing's link followed,
  open tabs following them; a Library module moved into a device is no longer listed in its modules; a drawing moved into
  an FPGA takes its language, into a microcontroller its code is made in its language (a hand-written HDL module refused
  there). A module its place still uses (instantiated in another of its files, its top, listed by another device) is
  asked about first, its users named: leave a copy there (`<module>_<target>`; a Library module's, Make Local Copy), or
  move it to the Library instead (the target device listing it). One command, one Undo (`core/module-moves.js`,
  `core/module-places.js`, `web/js/library-moves-ui.js`, `web/js/design-modules.js`). The MCP's new `move_module` does the
  same (`keep`: copy or library). Tests: module-places (unit), mcp-module-moves, the UI test module-moves (Portuguese).
