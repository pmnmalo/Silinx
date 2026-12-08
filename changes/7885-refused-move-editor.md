In short:

- A module refused where it is moved (dragged onto a device, Move to ▸) stays in front in its editor, instead of
  another tab.

In detail:

- **The editor in front after a refused or done move (#7885):** moving a module closes its editors to open them again
  where their files are; closing the one in front brought the last tab forward, and that tab was then taken for the one
  to put back in front (web/js/rename.js closeTouched), so with the module's tab not the last one the editor switched to
  the last tab: a schematic in an FPGA's folder dragged onto a PIC24, or its Move to ▸, refused, showed another file.
  The document in front is now the one before any editor is closed (Move to ▸, drag and drop, Move to Library, Make
  Local Copy, Rename of a module). Test: refused-move-editor (UI, the real mouse).
