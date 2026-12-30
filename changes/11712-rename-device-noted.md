In short:

- **A device's rename cut short is put right:** when the browser or Silinx stops in the middle of it, the project's next opening finishes the rename, or takes
  it back, and the console says so. Before, the device's folder could have its new name and the bench the old one.

In detail:

- **A device's rename as one noted change (#11712):** alone or beside others, its folder, the drawings' links, what the project keeps by its name and the bench are
  written as one change, noted first and asked for in one request; the MCP server's `edit_circuit` and `rename_file` too. A file that another program changed in
  between is never written over. In a project shared live it is made step by step, as before, and not noted.
