In short:

- **Eject:** a drawing's generated HDL made a source of its own, `<module>_copy`, no longer tied to the drawing (the
  module's menu in the Design pane, the MCP's `eject`).

In detail:

- **Eject (#7193, part of #7189):** the Design pane's menu of a module made from a drawing has Eject, and the MCP has `eject`
  (a drawing, or its HDL file): its generated HDL becomes a source of its own, its module `<module>_copy` (`_copy2`… when
  taken), its file beside the drawing's HDL, its text the generated one with its module renamed and its sync line gone, a
  line saying where it came from; the drawing and its HDL stay as they are (`core/eject.js`, `web/js/eject-ui.js`).
  Portuguese. Tests: eject (unit, the MCP: traffic's state diagram ejected twice, compiled, Check Syntax), UI eject.
