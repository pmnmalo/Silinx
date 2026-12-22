In detail:

- **Tests: nothing of a sign-in in the browser's storage (#9206):** `test/ui/standalone.test.js` reads the storage's keys
  once the project's opening is over and its own two keys (its back-up record, its view) are written. In WebKit they
  could come after, and passed for the sign-in's.
