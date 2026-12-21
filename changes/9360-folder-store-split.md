In detail:

- **The workspace folder's store a module of its own (#9360):** `web/js/project-store.js`, at 999 lines, split: `folderStore` in
  `web/js/folder-store.js`, the paths both stores take in `web/js/store-paths.js`, the code moved as it was and exported by
  `project-store.js` still.
