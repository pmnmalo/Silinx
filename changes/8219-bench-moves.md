In short:
- A drawing moved from a device or the Library to the bench leaves its HDL file behind (the bench has no HDL); moved
  back to a device or into the Library, its HDL file is made there.

In detail:
- **Moves and the bench's HDL** (#8219 phase 4): Move to ▸ Bench and the MCP's `move_module` remove a drawing's HDL
  file when the drawing goes onto the bench (`core/bench-hdl.js` `dropBenchHdl`), said in the console; one changed
  outside Silinx is kept in a version first (its reason `before-bench`, accepted by the page's version route) and its
  removal is a WARNING; the drawing's test benches are left out of the project, a WARNING each, their files kept. Move to
  Library (and `move_module` to `lib`) of a bench drawing makes its HDL file in `lib/` (`core/library-moves.js`); a copy
  of a bench drawing given to a device gets its HDL file there, a copy given to the bench none. The page's moves show
  their WARNING lines as warnings; English and Portuguese.
