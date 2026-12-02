In detail:

- **related-tests: the MCP tests of the boards (#6905):** a pull request that changes a board or device description
  (`core/boards*.js`, `core/devices*.js`) now runs the MCP tests that list every board and device (those that call
  `list_devices`) and its boards' and parts' own MCP tests (`test/mcp-<id>.test.js`), which import none of it: a board added
  for the Tang Primer 25K had broken `test/mcp-tangprimer20k.test.js`'s list unseen (scripts/related-tests.mjs). Tests:
  related-tests (a regression test that fails on the old selection).
