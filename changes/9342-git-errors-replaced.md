In short:

- **A Git command that succeeds clears its earlier error:** a push made after a pull, a merge completed once its conflict
  is resolved, a commit made again… no longer leave their old error in the Errors tab.

In detail:

- **Errors of the Git commands left in the Errors tab after they succeeded (#9342):** each command's errors and warnings are
  of a run of its own (`gitRun`, `web/js/git.js`), dropped when it is made again; another command's stay (a pull does not
  clear a push's rejection). Commit…, Push, Pull, GitHub Checks, Store Project in a GitHub Repository…, New Branch…,
  Switch Branch…, Merge Branch…, the branches' list, History…, a file of a commit opened or compared, Sign in with
  GitHub…. Test: `test/ui/git-errors-replaced.test.js`.
