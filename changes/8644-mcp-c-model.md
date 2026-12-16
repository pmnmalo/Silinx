In short:

- **MCP: a module's C model:** `related_view` with `view: 'c'` shows it, as the Processes' *View C Model* does.

In detail:

- **`related_view c`, View C Model (#8644):** a module's C model (`core/hdl-c.js`) through the MCP server: the module of an
  HDL source (its only one, the one named as the file, or `module`) or of a drawing's HDL file, elaborated from the
  project's HDL sources (its test benches left out) and written as C, the console's line first; nothing written; a
  module that does not elaborate or that a C model cannot hold refused with the interface's messages. The design
  elaborated and written as C, and its messages, moved from `web/js/c-model.js` to `core/c-model.js` `cModelOf`, the
  interface's through it. `core/mcp-parity-surfaces.js` maps View C Model to it. Tests: c-model (new), mcp-c-model
  (new), mcp-parity-surfaces.
