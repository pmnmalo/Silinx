In short:
- A device's folder follows its board: changing a Basys2 project to the Nexys2 in Design Properties renames basys2/ to nexys2/ (one Undo brings both back); a folder you renamed yourself keeps its name.

In detail:
- A single device's folder renamed with its board or device (#7410, core/device-folder.js folderForTarget): Design Properties and the MCP's set_design_properties move it (its silinx.json entries, its constraints, its drawings' links and its bench's device's name following), the console saying it, one Undo; only a folder with its target's default name, a name taken at the root suffixed (nexys2_2).
