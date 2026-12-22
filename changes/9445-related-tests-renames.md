In detail:

- **A renamed file's old name selects its tests (#9445):** `scripts/related-tests.mjs` counts a renamed file as changed under
  both its names, so a test that still imports or names the old one runs before the merge.
