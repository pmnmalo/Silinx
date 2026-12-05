In detail:

- **A test's "completed successfully" no longer passes a run with warnings (#6288, #6289):** a run with warnings ends
  `completed successfully with N warning(s)`, and 98 patterns of 39 test files stopped at `completed successfully`, so
  a new warning passed unseen. Each now says it ends there (`completed successfully(?! with)`), and the new
  repository-wide check test/success-patterns.test.js (in `REPO_WIDE` of scripts/related-tests.mjs) fails on a pattern
  that stops at it: a regular expression's end, a `RegExp` template's, an alternation other than `failed` (a wait for
  the run's end, which the test then asserts). The builds that have no warnings require each process's `ok`, no longer
  `ok` or `warn` (test/ui/open-toolchain, test/ui/standalone, test/mcp-collab's `synth ok` and its empty warnings),
  and test/open-toolchain's VHDL top with capitals (#31) and Post-Synthesis Simulation Model (#120) assert their
  warnings: #31's one, its three ports with no pin (a project with no board), and none for #120. The warnings this
  showed are expected and asserted exactly: test/ui/editing's Check Constraints (its UCF pins two ports of nine) and
  test/ui/project-rename's synthesis (its ports with no pin).
