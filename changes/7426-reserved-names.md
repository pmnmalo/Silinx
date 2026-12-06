In short:
- A device can no longer be named src, sim, lib or constraints, the project root's own folders; an older project's device so named is renamed with _2 when it opens, with a warning.

In detail:
- Reserved names (#7426, part of phase A): src, sim, lib and constraints name no device's folder: a rename, a new device and the MCP's edit_circuit refused with a console message; default names skip them; a project of before with a device so named has it renamed <name>_2 as it opens (its folder, files, drawings' links and bench), warned.
