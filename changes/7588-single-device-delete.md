In short:

- A single device's board deleted from its bench does what a multi-device project's device does: a question first when
  its folder holds sources, they leave the project, its folder stays in the Files view, one Undo brings it all back.

In detail:

- **A single device deleted from its bench (#7588, the maintainer's decision):** as a multi-device project's device
  (#7570), no longer "changes nothing" (#6906): its device's folder's sources (basys2/) leave silinx.json, the project's
  top module and test bench unset with them, its folder kept on the disk and in the Files view; a question naming them
  first, one Undo; Delete on its row in the Design pane too. The project stays a single device. A device placed on the
  empty bench again brings its folder's sources back (its label's folder, else its board's default) and its top module
  (its folder's one root) (core/device-remove.js singleFolder, placedFolder; web/js/bench-shape-ui.js,
  web/js/device-remove-ui.js placedSingle). The MCP's `edit_circuit` does the same and says so. Tests: device-remove
  (unit), mcp-system-folders, the UI tests bench-shape and device-delete.
