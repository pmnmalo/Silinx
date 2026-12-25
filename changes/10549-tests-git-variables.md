In detail:

- **Tests: a throwaway repository is the test's own (#10549):** with `GIT_DIR` or `GIT_WORK_TREE` set, as in a git hook, a test's
  `git init` and its commits went to the repository they name, the developer's own. `test/git-env.js` takes git's variables out as it
  loads, every test that makes a repository imports it, and a check refuses a new one that does not.
