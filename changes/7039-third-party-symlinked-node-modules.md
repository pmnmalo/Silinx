In detail:

- **The third-party notices' check in a worktree sharing the main checkout's node_modules (#7039):** `npm ls` run in a
  worktree whose node_modules is a link to another checkout's found the workspaces' links "invalid" and their
  dependencies "missing", and `scripts/third-party.mjs --check` failed though the notices were up to date. It runs
  `npm ls` in the checkout node_modules belongs to, when that checkout's lock file installs the same dependencies
  (a release's own versions apart); another lock file, or a link to a folder that is no checkout's node_modules, is
  said with what to run (`npm ci`). When `npm ls` fails, its own problems are said, not only "Command failed"
  (`scripts/npm-tree.mjs`; tests: npm-tree, third-party).
