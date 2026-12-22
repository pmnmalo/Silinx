In detail:

- **A pull request's check runs the tests that name their files from `import.meta.dirname` (#9732):**
  `scripts/related-tests.mjs` reads it as the file's own folder, as it does `path.dirname(fileURLToPath(import.meta.url))`,
  so a script such a test starts, and the examples and fixtures it reads, select the test: a change to
  `core/circuit-assemblies.js` now runs `test/mcp-circuit-example-bench.test.js`.
