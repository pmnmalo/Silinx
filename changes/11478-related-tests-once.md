In detail:

- **The choice of a pull request's tests made in less time (#11478):** `scripts/related-tests.mjs` reads the names of the MCP
  tools that a test calls once a test, where it tried a pattern for each tool on each test, and what each file imports once
  while the file is the same; the tests it chooses are the same. Its own test reads the repository once.
