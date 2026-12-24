In detail:

- **The Portuguese of the line of KiCad's libraries fetched took quadratic time on a long line of brackets (#10312):** 1.4 s for one of
  140,000 characters; it is linear now, and the same lines are translated. `test/i18n-project.test.js`, which failed on a slow
  Windows machine with no pattern at fault, compares lines 16 times as long, and runs every dictionary, those loaded after
  start-up too.
