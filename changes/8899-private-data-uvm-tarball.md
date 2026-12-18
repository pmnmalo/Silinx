In detail:

- **The published files' privacy check skips the pinned UVM tarball (#8899):** `check-private-data.mjs --files` (the
  Pages site, the releases) no longer reads Accellera's UVM tarball, known by its pinned SHA-256 (`core/uvm-lib.js`),
  as it does not read a package of `node_modules/`: its documents name Accellera's lists and its own build's folders,
  which broke the dev site's deployment. Any other file at its path is scanned. Tests: private-data.
