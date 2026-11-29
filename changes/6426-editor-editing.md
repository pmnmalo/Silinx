In short:

- **The code editor edits as a real one:** Ctrl+D (Cmd+D) selects the next occurrence of a word to type over all of them,
  Alt+click adds a cursor and Alt+drag selects a rectangle; the editor's ⋮ menu chooses the indentation (2 or 4 spaces,
  tabs), shows the whitespace, the indent guides and wraps long lines; a strip at the editor's right marks where the
  errors, the warnings and the selected word are in the whole file.

In detail:

- **The text editor's editing and view (#6426):** multiple cursors (`EditorState.allowMultipleSelections`, the
  rectangular selection), their number in the status line; the text editor's toolbar has its ⋮ menu at its right end
  (`web/js/editor-view.js`): Indentation (Spaces: 2, Spaces: 4, Tabs; Tab inserts it, the status line says it), Show
  Whitespace, Indent Guides, Word Wrap, each editor's its own and the last ones remembered per language for its next
  editor (Python's 4 spaces by default). The scrollbar's marks (`web/js/editor-marks.js`, chosen over a minimap): an
  error's, a warning's, the search's and the selected word's occurrences, a click going to the line. The view only: no
  MCP tool. `test/ui/editor-view.test.js` (Portuguese), `test/ui/text-editor-bar.test.js` (the status line's indentation).
