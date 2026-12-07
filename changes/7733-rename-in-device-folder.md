In short:
- In a multi-device project, a device's file renamed to a path outside its folder stays in that device's folder, as in a single device project.

In detail:
- Rename (the Files view's, the Design pane's, the MCP's rename_file) keeps a multi-device project's file in its device's folder, read from its path, when the new path is typed outside it; one typed into another device's folder or lib/ as typed (#7733).
- A single device's folder read from a project with no constraints leaves the Library's and the bench's own files (lib/, the root's src/ and sim/) out, as its comment said (core/import-source.js deviceDir) (#7733).
