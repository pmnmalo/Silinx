In detail:

- **A project's files written by one module (#9761, step 2, the writing):** what a file's write refuses, keeps first and
  registers, and what a save of the project's description keeps, were written in `server/projects.js` and again in
  `web/js/project-store.js`; they are in `core/project-write.js`, each place giving only how its bytes are written and the
  checks that are its own. Nothing changes: the same files and the same answers, refusals included, on every example, in
  the three places.
