In short:

- **Pull from GitHub in the browser edition:** a file the pull deletes is closed, and a line typed while a pull runs is
  no longer lost.

In detail:

- **Browser edition: a file deleted by Pull from GitHub stayed open, said as changed (#9524):** it is said deleted and its
  document closed, as in the server editions (`web/js/git.js` `rereadFiles`, shared with Switch Branch… and Merge
  Branch…); one with typing not saved yet asks which to keep.
- **Browser edition: a file edited and saved while a pull, a switch or a merge downloads GitHub's files (#9524):** the
  command wrote or deleted it over the edit. The files are compared again after the download (`core/git-rest.js`): one
  edited meanwhile is a conflict, and nothing is pulled. Tests: `test/git-rest.test.js`, `test/ui/git-browser.test.js`.
