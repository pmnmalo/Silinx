In short:

- A drawing's or a source's open tab follows its file when Move to Library moves it, or when a board placed on a Circuit
  project's bench moves the project's files into the device's folder: it stays open at the new place, no longer closed.

In detail:

- **The tabs follow their moved files (#7539):** Move to Library (and Make Local Copy) closed the documents of the module's
  files and never opened them again; a board placed on a circuit's bench moved src/ into the device's folder and the
  project opened again without them. Now Move to Library closes them as Rename does (web/js/rename.js closeTouched, their
  places and the one in front kept) and opens them again at their files' new places (lib/…), and the bench's change opens
  the documents of the files it moved at their new places, the one in front kept in front
  (web/js/bench-shape-ui.js). The tabs' order and the one in front stay; a document's own undo history starts again
  with it (as Rename's). A view of the interface only: no MCP tool. Tests: the UI test tabs-follow-moves (both cases), which
  fails before.
