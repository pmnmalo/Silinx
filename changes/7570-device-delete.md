In short:

- Deleting a device from the bench asks first when its folder holds sources, naming them: they leave the project, but its
  folder stays in the Files view, to be added back; one Undo brings it all back. A device's row in the Design pane and
  its part in the Circuit editor have a Delete item.

In detail:

- **A device deleted from the bench (#7570, the maintainer's decision):** a multi-device project's device (a single
  device taken off its bench still changes nothing and asks nothing, #6906) leaves the project's hierarchy; its folder
  stays on the disk and in the Files view (nothing deleted nor trashed); its sources leave silinx.json (no longer compiled
  nor listed; a drawing excluded), the Library's untouched (core/device-remove.js). A confirmation, only when its folder
  holds sources, names them and says they can be added back, and the console says it; a device with none is asked
  nothing. It is one command (web/js/device-remove-ui.js): the bench written without its part and silinx.json without
  its sources, one Undo putting the device, its sources and its top back. They come back by Add to Project, or by a
  device of the folder's name placed on the bench again: its sources back in the project and its top module its folder's
  one root module. A device's row in the Design pane and its part in the Circuit editor (a right-click: Properties… and
  Delete, web/js/circuit-part-menu.js) have Delete; the Circuit editor's right button no longer starts a drag. The MCP's
  `edit_circuit` does the same and says so (a board deleted, then placed again); `delete_folders` stays the way to move
  the folder to the trash. Tests: device-remove (unit), mcp-system-folders, the UI test device-delete (with and without
  sources, the question, Cancel, Undo, the part's menu, placed again, Portuguese).
