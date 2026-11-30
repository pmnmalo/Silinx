In short:

- **Versions in the Design pane:** the project's row has Save Version… and Versions… (the ISE style's Project menu
  had them); every source's row has Versions…, that file's history: the versions that changed it, each opened,
  compared with now or restored alone.

In detail:

- **The project's versions in the Design pane (#6529):** the project row's menu has Save Version… and Versions…
  after Share Project…; a module's row (a drawn module: its drawing's) and a file's (the Files page) have Versions…,
  the versions that changed that file, newest first, each with what it did to it (added, changed, removed in it),
  Open (read only), Compare (with now) and Restore (that file alone, the project kept as a version first); none on a
  followed project's page. core/versions.js `fileVersions` finds them by the versions' own hashes (a version thinned
  out hides no change), the store's `list(name, { path })`, the route's `?path=`, and the MCP's `versions` `list`
  with `path`. Portuguese labels; docs/user/en/projects.md.
