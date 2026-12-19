In detail:

- **A module placed on the bench in the Design pane (#6874):** its row under the project's, `U1 : inc2`, its module's
  badges, tagged Virtual, and its module's own instances under it to any depth (`u0 : inc`, `u1 : inc`), as a top's are,
  in a project with no device and in one with a board (#8223's rows); the MCP's `project_info` the same in `instances`.
  Tests: test/mcp-circuit-ics.test.js and the UI test test/ui/bench-module-rows.test.js; the specification says it
  (docs/PROJECT.md).
