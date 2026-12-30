In short:

- **Rename Folder cut short is put right** at the project's next opening, and the console says so: the folder's drawings no longer keep naming files in the old folder.

In detail:

- **A folder's rename as one noted change (#11715):** the folder, the links of the drawings to its files, and the paths the bench's devices hold in it, are written as one change,
  noted first, in the Files view and by the MCP server's `rename_file`. A file that another program changed since is never written over.
