In short:

- **A Git command is no longer refused with "index.lock: File exists"** because Silinx was reading the status.

In detail:

- **A Git command refused because Silinx was reading the status (#9470):** the status the page reads by itself took git's
  `.git/index.lock`, so a commit, a merge or a switch chosen at that moment stopped with "Unable to create
  '…/index.lock': File exists"; Silinx's git now takes no optional lock (`GIT_OPTIONAL_LOCKS=0`, `server/git.js`). Test:
  `test/git.test.js`.
