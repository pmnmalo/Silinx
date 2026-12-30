In short:

- **Deleting a microcontroller's program in Silinx** leaves its device with no program set, and Build takes the one written after it;
  one Undo puts back the file and the top.

In detail:

- **A program set as its device's top, deleted in Silinx (#11753):** by the Files view's Delete File… or Delete Folder…, by Remove with
  its files deleted, or by the MCP server's `delete_file` and `remove_from_project`, the device has none set from then on, said in
  the console, and its build finds its program as for a device that never had one. In a project shared live the owner's page does it.
