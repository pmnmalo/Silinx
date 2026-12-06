In detail:

- **Preferred Language's and Source Properties' conversion written once (#6272):** web/js/drawings-lang.js no longer
  re-implements core/drawing-sync.js's: Design Properties' Preferred Language, a device's language and Source
  Properties' choice call `drawingsInLanguage` and `setSourceLanguage` (the MCP's `set_design_properties` and
  `set_source_properties`') on the page's store, with the interface's hooks: each drawing's editor saved first, given
  the drawing in its language, its HDL made again where the user works (`syncDrawingHdl`). The drawings converted are
  the project's files', as the MCP's. Test: drawing-sync (the hooks' order and what they are given).
