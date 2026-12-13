In short:

- **Make Library Module and Move to ▸'s Move to Library ask about the sub-modules too:** as Move to Library does, so
  that the other device does not list a Library module whose sub-modules are left in another device's folder.

In detail:

- **Every way into the Library asks about a module's sub-modules (#8236):** Move to ▸ of a module its place still uses,
  answered Move to Library, and a row dragged with Option / Ctrl, answered Make Library Module, ask Move All to Library,
  Only This Module or Cancel, as Move to Library (#8229); the sub-modules that go are listed by the target device too
  (`core/module-moves.js` moveModule's and copyModule's `submodules`, `web/js/library-moves-ui.js`); the MCP's
  `move_module` (keep library, or to lib) and `copy_module` (as library) take `submodules` (true or false), refused
  without, its sub-modules named.
