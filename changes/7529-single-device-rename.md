In short:
- A single device's name can be changed in its Properties: its folder is renamed with it, as a multi-device project's device's is.

In detail:
- A single device renamed (#7529, the maintainer's decision): its Properties' Id (the Circuit editor's side panel on the bench, #7522) and the MCP's edit_circuit set label on its part rename its folder with it (core/device-folder.js deviceRename, renamedDevicePart; web/js/device-rename.js): its files, constraints, drawings' links and its bench part's paths follow; a name that is no identifier, a reserved one (src, sim, lib, constraints) or one taken at the project's root refused, said. Portuguese; docs/PROJECT.md.
