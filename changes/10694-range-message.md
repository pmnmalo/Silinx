In detail:

- **An elaboration error in Portuguese (#10694):** "range is not constant", said of the range of a parameter whose
  length is known at run time only, where a constant one is needed, had no translation: `test/i18n-hdl.test.js` failed.
