In short:

- **A device's deletion cut short is put right** at the project's next opening, and the console says so: before, the MCP's could leave the device on the bench with its
  folder already in the trash.

In detail:

- **A device deleted from the bench as one noted change (#11717):** the bench and the project without its sources are written as one change, noted first, by the bench's and
  the Design pane's Delete and by the MCP server's `edit_circuit`; its `delete_folders` puts the folder in the trash last.
- **A lone device deleted in the interface** leaves the project with no constraints file of its own, as the MCP server's deletion did and as the specification says. The device placed again has
  its file back, as before.
