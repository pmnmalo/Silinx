In short:

- **New projects and imports are whole or not there:** Silinx stopped while it makes or imports a project no longer leaves a part of it,
  with its name taken.

In detail:

- **A project is made aside, then moved into place (#11405):** New Project and every import write it in a hidden folder of the
  workspace, moved to its place by one rename; a server stopped on the way left a project with some of its files, or a folder with no
  `silinx.json` whose name was refused. The hidden folders a stop leaves, a clone's too, go to the `.trash` when they are an hour old.
