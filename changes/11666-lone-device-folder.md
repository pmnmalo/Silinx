In short:

- **Rename Folder renames a device alone on its bench again,** and now its name on the bench goes with the folder.

In detail:

- **Rename Folder, and the MCP's `rename_file`, of the folder of a device alone on its bench rename the device (#11666),** as its Properties' Name does: its
  name on the bench, its constraints, its top, its program and its settings with it. It was refused since #11645; before, the folder alone was renamed, the
  device keeping its old name and a processor board losing its program. The folder of one of several devices is still refused.
