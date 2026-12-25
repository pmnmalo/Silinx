In detail:

- **Every pull request checks that the emulators' warnings are in Portuguese (#10637):** `test/i18n-engine-warnings.test.js`,
  which reads the packages' source files from their folders, is one of the repository-wide tests (`REPO_WIDE`): a new
  module's warning with no translation no longer passes its pull request's check.
