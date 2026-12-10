In detail:

- **A multi-device project of before whose migration is refused read as one again (Fixes #8045):** a project of format 5
  holding a System document its migration onto the bench refused (a node's board with no part on the bench, a document
  of version 1), its bench holding one device or none, was read from its bench alone (#7925 A3): no System row in the
  Design pane, its document's reason never said. While it holds that document, it is read as its description said (its
  profile `system`): `core/project-kind.js` readAsSystem, used by `core/project-system.js` projectSystem, the Design
  pane and the document's note. Tests: project-system (a regression test, failing on the old code); the UI tests
  system-doc-file and system-node-folders pass again.
