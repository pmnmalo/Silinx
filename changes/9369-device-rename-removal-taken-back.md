In short:

- **A device renamed or removed, and Rename Folder…** that fail halfway (a full disk, a file that cannot be written) leave
  the project as it was.

In detail:

- **A device's rename and removal are done whole or not at all (#9369):** when one of their writes failed, the bench, the
  folder's name, the drawings' links and `silinx.json` could be left disagreeing. What was done before the error is now
  taken back (a folder renamed back, one sent to the trash moved back from it), the error says so, and the command can be
  tried again; Rename Folder… and the MCP's `edit_circuit` too.
- **A folder's rename still under way when another project is opened (#9391)** writes its drawings' links in its own project
  only, never in the one opened.
- **A `silinx.json` that could not be saved (#9369)** no longer makes every reload of the project fail until the next save.
