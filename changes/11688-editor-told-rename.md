In short:

- **An editor of a project shared live** who renames a device that has files is told why its name is put back: its owner renames it.

In detail:

- **The editor is told the owner's reason (#11688):** a device that has files is renamed by the project's owner alone, its folder
  with it (#11641), and only the owner's console said so. The editor's console, and the MCP's `follow_project` write, now say
  that the change is not written and is put back, and why.
