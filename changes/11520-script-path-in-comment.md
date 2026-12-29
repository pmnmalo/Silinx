In detail:

- **related-tests: a page script named in a UI test's comment (#11520):** a pull request that changes a page script runs
  the UI tests that name it by its whole path (`web/js/task-hierarchy.js`) anywhere in their text, a comment too, not
  only in quotes; a hub still selects its own UI test only.
