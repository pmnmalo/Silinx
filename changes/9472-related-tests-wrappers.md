In detail:

- **A core change selects the tests that reach it through a page module's wrapper (#9472):** `core/constraints-check.js` now
  selects `test/constraints-format.test.js`, which imports `web/js/constraints-format.js`, whose functions only call it.
