In detail:

- **The bench migration's record read and written as a project's own file (#6948):** `.silinx/bench-migrated.json`
  (the System documents a multi-device project's migration onto its bench removed) goes through `server/own-files.js`,
  as the project's other own files under `.silinx/`: a symbolic link at its place replaced rather than written through,
  one there or on its way never followed when it is read, the record written atomically.
