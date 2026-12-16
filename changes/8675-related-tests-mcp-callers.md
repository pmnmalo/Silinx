In detail:

- **A pull request's related tests: the unit tests that call a changed MCP module's tools (#8675):** besides the
  `test/mcp*.test.js` that name one of its tools, any other unit test that calls one through a helper
  (`ok('set_process_properties', …)`) is selected (`scripts/related-tests.mjs`; #8617 broke
  `test/system-example.test.js`, which its related tests did not select, #8673).
