In short:

- **Undo** keeps the sources and properties that another window or tool (the MCP server) added to the project since.

In detail:

- **Undo and Redo of a project's description (#9325):** they wrote the whole earlier `silinx.json` back, and a source, a
  stimulus or a property that the MCP server or another tab had added since left the project without a word. They now take
  back, or make again, what the command itself changed, and keep the rest, as a page's save does.
