In short:

- **Verification Plan… and Run Regression:** the Simulation tab's menus edit the project's verification plan, show it
  against its last regression, and run every check at once, its report in the console.

In detail:

- **The verification plan and the regression in the interface (#8704):** the Verification Plan dialog
  (web/js/verification-plan-ui.js: the items against their last verdicts, added, edited, removed, saved; Save and Run
  Regression) and Run Regression (web/js/regression-run.js), both loaded when chosen; a regression's proof by Verify's
  functions in core/regression-prove.js, the MCP's and the interface's alike; Portuguese.
