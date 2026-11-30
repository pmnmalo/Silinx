In detail:

- **The console's RegExp escape (#6486):** `web/js/console.js`'s `atLine` uses `escRegExp` (`core/escape.js`) instead of a copy of its own, which `test/ident-escape.test.js` (#4772) refused on main. No change of behaviour.
