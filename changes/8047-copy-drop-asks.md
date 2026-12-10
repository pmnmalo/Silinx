In short:

- **A module dragged with Option / Ctrl:** in the Design pane, a module's row dragged onto a device's or the bench's
  row with Option (macOS) or Ctrl (Windows, Linux) held asks whether to duplicate it there or make it a Library module
  that both places use.

In detail:

- **The copy drop asks (#8047):** Duplicate (a copy of its own there, `<module>_<place>`), Make Library Module (into
  `lib/`, its device listing it, the place given it by reference: a device's Modules listing it, the bench a virtual
  chip of it) or Cancel; a Library module is only referenced, not asked about; a plain drag still moves it
  (`core/module-moves.js` copyModule, `web/js/library-moves-ui.js`). The MCP's new `copy_module` does the same.
  Move to ▸'s "Move to Library" onto a microcontroller now has it list a drawing that has its generated HDL (it
  was taken for a hand-written module and not listed).
