In detail:

- **Two tests that look for a text that must not be there read every module, not one by name (#11022):** a copy of the
  flows' progress reader is looked for in all of `server/`, and the removed status bar's `status()` in all of `web/js/`,
  so code moved to another module is still checked.
- **The test of why a tool cannot be used runs on every pull request (#11022):** `test/tool-reasons.test.js` reads whole
  folders, so no changed file selected it; it is one of the repository-wide tests now (1.3 s).
