In short:

- A System project keeps its System on its bench: an old project's System document is moved onto its bench when the
  project opens (a version kept before), and a new System project has a bench and no System document.

In detail:

- **Old System projects migrated when they open (#6477, the bench-only design's phase 2):** a System project (or a
  processor board's Board project) opened in the interface, by the server or by an MCP tool has its System document
  written onto its bench (`migrateToBench`) and removed, a version "before-migrate" kept first; a project not trusted, or
  one with a board with no bench part, stays as it is. Its System keeps its name. The tools that named the old document
  (`check_system`, `simulate`'s System) take its old name for the bench (`.silinx/bench-migrated.json`); `edit_system`
  refuses a bench: its boards are edited as its parts.
- **New System projects bench-only (#6477):** New Project's System and `new_project`'s system mode make a bench,
  `bench/bench.circ.json`, and no System document; the System editor and the firmware, constraints and Arduino flows
  write a node's settings through to its part (`systemFileText`), its links as cables.
- **A board's node renamed or removed on the bench (#6477):** `edit_circuit`'s `label` on a board part of a bench-only
  project renames its node and its folder; a board deleted keeps its folder unless `delete_folders` says so. The Parts
  panel and `edit_circuit` offer the Terminal and MQTT broker only where the project's profile allows them.
