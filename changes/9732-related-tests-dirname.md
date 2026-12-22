In detail:

- **A pull request's check runs the tests that name their files from `import.meta.dirname` (#9732):**
  `scripts/related-tests.mjs` reads it as the file's own folder, as it does `path.dirname(fileURLToPath(import.meta.url))`,
  so a script such a test starts, and the examples and fixtures it reads, select the test: a change to
  `core/circuit-assemblies.js` now runs `test/mcp-circuit-example-bench.test.js`.
- **It also follows the scripts the tests start (#9732):** a change to a module that a program of `scripts/` reaches, at
  any depth, runs the tests that start that program, even when the module has tests of its own (`core/circuit.js` and
  `core/circuit-templates.js`, the same test). The programs of `bin/` and `server/`, which reach most of the core, are not
  followed.
