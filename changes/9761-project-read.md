In detail:

- **A project's files read by one module (#9761, step 2, the reading):** a file's path spelled as the project spells it, a
  file read as text or as bytes, the sources with their texts and what a list says of a project were written in
  `server/projects.js` and again in `web/js/project-store.js`; they are in `core/project-read.js`, each place giving only
  where its bytes come from and the checks that are its own. Each folder's names are listed once in a call in both
  editions (#9842). Nothing they answer changes: the same results on every example, in the three places. One difference
  more in the table: a source its description spells in another case than its file is missing in the browser edition alone.
