In short:

- **A project of a newer Silinx opens read-only:** an older Silinx no longer writes over a project a newer one saved, which
  lost what that one added; its editors open read-only and the console says why.

In detail:

- **A project of a newer Silinx version read-only (#7190, part of #7189):** a project whose silinx.json is in a newer
  format than this Silinx's opens read-only: the console's warning says so ("a project of a newer Silinx version…"), its
  editors open read-only with the notice "Read-only, a project of a newer Silinx" at the right end of their toolbar, and
  it is not migrated when it opens; the local server's and the browser edition's stores refuse every write of its
  description and files with the message (a 409; `build/`'s outputs still written), and so do the MCP's tools, whose
  `project_info` says it is read-only (`core/doc-format.js` newerProjectRefusal, `web/js/newer-project.js`). Before, an
  older Silinx only warned and wrote over it. In English and Portuguese. Tests: newer-project (the server, the store,
  the migration, the MCP), doc-format, UI newer-project (every editor, nothing written, Portuguese), UI newer-drawing.
