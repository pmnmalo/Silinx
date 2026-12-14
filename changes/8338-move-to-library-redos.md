In detail:

- **Move to Library's Portuguese lines in linear time (#8338, #8339):** two of the patterns that translate Move to
  Library's line (web/js/i18n-project.js) repeated a group holding `.+`, so a long line of a certain shape backtracked
  exponentially (CodeQL js/redos, alerts #269 and #270): the modules' files are now matched as `[^()]+`, and the line's
  tail as one `; .+`. The same lines translated as before. Tests: i18n-project (the Portuguese of one module, several
  and a bench drawing's; CodeQL's texts in a few milliseconds, seconds before).
