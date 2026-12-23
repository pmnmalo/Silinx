In detail:

- **The tests' own git on Windows (#9913):** an empty configuration file of the test's own (`test/git-env.js`) instead of
  `os.devNull`, which git does not open there: five tests of the project's watch failed at `git init`.
