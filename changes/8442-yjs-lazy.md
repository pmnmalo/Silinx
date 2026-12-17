In short:

- The app starts with less code: the live sharing's library (Yjs) loads only with a shared or followed project.

In detail:

- **Yjs off the start-up (#8442):** web/js/project-watch.js read a drawing's editor and its view settings through the
  live binding (web/js/collab-drawing.js) and the shared structure (core/collab-model.js), which pulled Yjs into the
  start-up. `editorOf` / `modelOf` moved to web/js/collab-editor.js and `viewFields` / `withoutView` / `withView` to
  core/collab-kinds.js (both modules still export them), with no change of behaviour: 682 → 645 modules, 3,736 → 3,623
  KiB of eager code, the budget lowered with the same headroom.
