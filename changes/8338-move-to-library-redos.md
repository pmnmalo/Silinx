In detail:

- **Move to Library's messages in Portuguese in linear time (#8338, #8339):** two patterns of `web/js/i18n-project.js` (a
  move of several modules, a bench drawing's move with what was made) could match a long line two ways and backtrack
  exponentially (CodeQL js/redos, alerts #269 and #270); each module's moves are now matched within brackets of no bracket
  and the tail as one `; …`, with the same translations (`test/i18n-project.test.js`).
