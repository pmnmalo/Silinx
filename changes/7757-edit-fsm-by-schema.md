In detail:

- **edit_fsm's `by` within the arguments' check (Fixes #7757):** the schema of move_items' `by` ([dx, dy], #7707) no longer
  says `minItems`, a keyword the MCP's arguments check (server/mcp-args.js) does not know: test/mcp-args.test.js passes on
  main again. `maxItems: 2` kept; a `by` of one number refused by the tool itself. Tests: mcp-args, mcp-fsm (a `by` of one
  number, of three).
