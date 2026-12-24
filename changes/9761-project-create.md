In detail:

- **A new project made by one module (#9761, step 2, the creation):** what a project is made of, an empty one or an example's
  copy on its board, on another or on none, was written in `server/project-create.js` and again in
  `web/js/project-store.js`; it is in `core/project-create.js`, each place giving only how the example is read and how the
  project is written. The same files and the same answers for every example, in the three places, an import's and the MCP's
  included. Two things change on the local server: a project is listed once its board's pins are written too, its
  `silinx.json` being the last file made; and a folder of its name that another program makes meanwhile is left as it is, the
  name said as taken.
