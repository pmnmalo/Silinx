In detail:

- **A test that builds on the "+ VGA" boards is its family's (#11167):** `scripts/related-tests.mjs` knew a family's boards by their plain
  names only, so `test/examples-pixel-clock.test.js`, on four Gowin boards with their VGA connector, was of no family:
  `test/related-tests.test.js` failed on `main`, and a change to the Gowin's flow did not select it.
