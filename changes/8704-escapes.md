In short:

- **Escapes:** a bug found late, on the board or by a teacher, is recorded in the verification plan with its cause and
  the test bench that keeps its case; every regression runs it and says whether the bug stays away.

In detail:

- **The verification plan's escapes (#8704):** `escapes` in verification.json (core/verification-plan.js: what was seen,
  who found it and when, its cause, its test), run by every regression (core/regression.js: kept or back), the MCP's
  `verification_plan` (`escapes`) and the Verification Plan dialog's Escapes (web/js/verification-escapes-ui.js);
  Portuguese.
