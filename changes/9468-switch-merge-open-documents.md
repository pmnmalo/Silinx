In short:

- **Switch Branch… and Merge Branch… update what is open:** an open drawing or text file shows the branch's content at
  once, instead of the previous branch's.

In detail:

- **Open documents left on the previous branch's content after Switch Branch… and Merge Branch… (#9468):** the server took
  their writes for the page's own and did not tell it (`server/server.js` `TOLD`); told now, as a pull's: an open document
  with no changes of its own reads its file again, with no question at its next edit. In the browser edition, the document
  of a file the branch does not have is closed. In a project shared live, the editors' documents follow too. Tests:
  `test/project-watch.test.js`, `test/ui/git-branch.test.js`, `test/ui/git-browser.test.js`,
  `test/ui/git-branch-shared.test.js` (shared live).
