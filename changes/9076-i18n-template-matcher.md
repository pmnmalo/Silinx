In detail:

- **The unused translations' test no longer backtracks for hours (#9076):** `test/web-i18n.test.js`'s #1405 test
  matched every Portuguese key against a regular expression per template literal, one lazy wildcard per `${…}`; a
  template of several `${…}` side by side made it backtrack exponentially (3 h 41 min locally, the 60-minute cancel
  on CI). A template's parts are now matched in order, linearly (the first a prefix, the last a suffix, the others
  at their leftmost place between them), with the same answers on every template and key of the sources; a
  regression test times a template of seven `${…}` side by side.
