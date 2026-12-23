In detail:

- **A project's files renamed and deleted by one module (#9761, step 2, the renaming and the deleting):** what a rename or a
  delete refuses, the order of its steps and what the project's description says after it were written in
  `server/projects.js` and again in `web/js/project-store.js`; they are in `core/project-move.js`, each place giving only
  how a file is moved or removed, its trash and the checks that are its own. Nothing changes: the same files and the same
  answers on every example, in the three places, refusals and steps that fail half-way included.
