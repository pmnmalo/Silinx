In detail:

- **A project's own files reached with no symbolic link (#6931):** the files the server keeps in a project, the
  snapshots, versions and last merge's backup in `.silinx/` and the reports, FPGA view's caches and capture in `build/`,
  are read and written through `server/own-files.js`: no part of their path from the project's folder may be a symbolic
  link, a file is read once it is open and checked to be the project's, and one is written whole beside it then renamed
  over it, so a link at its place is replaced, never written through. Synchronize with ISE reads and writes the `.xise`
  by the file routes' rules (neither a hidden file nor `silinx.json`, once its links are followed), the zip export and
  Merge Contribution read the project's files opened then checked, and grading never reads an exercise in a hidden
  folder.
- **Trust records follow their folder (#6931):** a trust record made with no id (a new project's, the first run's
  migration of one with none) takes the project's id the first time it is matched with one, and the record of a folder
  deleted outside Silinx is removed when the projects are listed: a folder put at its place later is untrusted.
