In detail:

- **A test's mark removed with no partial replace (#6029):** `test/mcp-intel.test.js` dropped a board's trailing `*`
  with `replace('*', '')`, which CodeQL flags as an incomplete replace (alert 232); it now slices it off. Tests only.
