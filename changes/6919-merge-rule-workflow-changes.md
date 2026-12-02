In detail:

- **A pull request that changes the workflows or the test planner is read before it is merged (#6919):** its own copy
  of `.github/**`, `scripts/related-tests.mjs` and `scripts/test-shard.mjs` runs its `related-tests` check, so the
  merging rule (CLAUDE.md) asks for their diff to be read first, the check green or not.
