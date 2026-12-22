In detail:

- **A pull request's check runs every quick test that reads the sources by folder (#9518):** 23 test files more in `REPO_WIDE`
  (`scripts/related-tests.mjs`), about 12 s in all. A change of a file they read did not select them, and what they refuse
  reached main.
