In detail:

- **The test timings name only test files that exist (#7872, #7873):** `test/timings.json` still had
  `test/mcp-node-try.test.js` and `test/ui/node-try.test.js`, removed when the MCP's try_it replaced them (#7785), so
  test-shard failed on every operating system's part that runs it. Tests only.
