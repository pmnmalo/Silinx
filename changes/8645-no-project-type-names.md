In detail:

- **No code name of a type of project (#8645):** `isSystemProject` (`core/project-kind.js`) is `systemOnBench`
  (`core/project-devices.js`'s, which it was, re-exported by project-kind.js for its importers), and the Design pane's
  `systemProject` (`web/js/design-bench.js`) is `devicesInFolders`, as docs/PROJECT.md asks (no method or property
  names a type of project, #7925); every importer in core/, server/, web/js/ and the tests renamed, no behaviour
  changed. `core/source-types.js`'s comments cite #8219 for a project with no device's HDL (made in memory, no file).
