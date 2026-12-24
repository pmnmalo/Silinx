In detail:

- **`test/related-tests.test.js` failed on `main` for one more test of the HDL translator (#10288):** it counted the tests that a
  change of `core/translate-to-verilog.js` selects, and failed at 55, which the translator's own new test made. They are not
  counted any more: the four circuits' tests that only a climb through the circuits' modules brings are the check, by name.
