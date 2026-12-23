In detail:

- **The UI tests wait for the project's git status before a Git command (#9884):** one helper, `test/ui/git-open.js`,
  used by the ten test files that open a repository and then choose a Git command; some asked for the command before it
  was enabled and failed on a slow machine.
