In detail:

- **A run test's regular expression that backtracks without end no longer freezes the Exercise document (#9764):** Run Visible Tests, Run
  All Tests and Expected from the Reference try an expected text's `/…/` in a Worker (`core/pattern-worker.js`), ended when the test's
  time is over: Time Limit Exceeded, as `silinx grade` says, and the page answers meanwhile.
