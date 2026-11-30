In short:

- Circuits: the Part editor: a part of your own made and changed on its footprint, its pins named and directed, its
  truth table's rows edited, checked as it is saved; New Part… opens it.

In detail:

- **The Part editor, phase 4a (#6522, #6394):** `web/js/part-editor.js` (a document, `web/js/part-doc.js`, for a
  `parts/<id>.silinx-part.json`, loaded on first use): its canvas the footprint and its pins (a click selects one), its
  Properties panel the pin (name, direction), the identity (name, number, footprint, family, source, author, licence)
  and the behaviour (drawn only, or a truth table: its delay, its rows added, changed and removed); its status line the
  pins', inputs', outputs' and rows' counts; undo and redo; Check and its problems in the console. Each edit a pure one
  of `core/part-edit.js` (the table's inputs and outputs following the pins by name; `pinPlaces` the circuits'). Saved
  through the import's check (`importPartText`, as the MCP's edit_part), a draft that does not pass kept unsaved with
  its reason; ⋮ ▸ Edit as JSON… the package's text. The Parts panel's New Part… asks the part's id and opens it in the
  editor; Edit Part… opens it there. Portuguese labels. Docs: circuits. Tests: part-edit, UI part-editor,
  circuit-part-packages, editor-toolbars (its status line), i18n.
