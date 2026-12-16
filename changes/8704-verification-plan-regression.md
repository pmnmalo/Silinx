In short:

- **A verification plan and a regression (MCP):** a project's `verification.json` says, per module, what is checked,
  how (directed, random with its seeds, formal) and what counts as done; the MCP's `regression` runs every check and
  every test bench at once and reports each item done or not.

In detail:

- **The verification plan and the regression, core and MCP (#8704):** `core/verification-plan.js` (the plan's format and
  its problems), `core/regression.js` (the checks, a test bench's run until it ends, the items' verdicts from the
  method's evidence, the report), the MCP's `verification_plan` and `regression` (server/mcp-regression.js, the `verify`
  set; a proof through `verify`, its counterexample not written; the result kept in `build/regression.json`).
