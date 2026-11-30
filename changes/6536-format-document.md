In short:

- **Format Document:** the editor's ⋮ menu, its context menu and Shift+Alt+F set a source's indentation and spaces
  right: C, C++ and sketches reindented by their braces, an assembly's labels at the margin and its statements in,
  Python's tabs made spaces, JSON written again; the code itself never rewritten, one Undo giving it back.

In detail:

- **Format Document (#6536):** `core/format-source.js` formats a source (its line ends kept); the editor's command
  (`formatDocument` of `web/js/editor-view.js`: one undoable edit, line by line where the lines stay, with the editor's
  indentation; hidden on a read-only file) and the MCP server's new `format_file` (`server/mcp-format.js`, the files
  set: the file written when it changed, its lines changed counted) use it. `test/format-source.test.js` (every
  example's C, assembly and Python: only spaces changed, once enough, still checked clean), `test/mcp-format.test.js`,
  `test/ui/editor-format.test.js` (Portuguese).
