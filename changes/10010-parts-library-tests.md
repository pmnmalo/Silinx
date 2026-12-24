In detail:

- **A pull request's check runs the tests of the whole parts library when an IC is added (#10010):** a change to a list that
  `core/circuit-parts.js` spreads into `PARTS` (`core/circuit-msi.js`) runs the tests that read the whole library and the
  UI tests of the lists' names; a changed `core/<name>.js` runs `test/ui/<name>.test.js` when there is one.
