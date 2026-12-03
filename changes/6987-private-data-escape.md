In detail:

- **The private-data scan escapes its values with the shared RegExp escape (#6987):** `scripts/check-private-data.mjs`
  imports `core/escape.js`'s `escRegExp` instead of its own copy (`test/ident-escape.test.js` failed on `main`).
