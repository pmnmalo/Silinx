In detail:

- **No file URL's pathname in the code either (#6794):** `test/url-pathname.test.js` checked the tests and the research
  scripts only, and only a pathname taken at once (`import.meta.url).pathname`, `fixture(…).pathname`). It checks
  `core/`, `server/`, `scripts/`, `web/js/` and the packages' `src/` too, and a file URL's pathname taken in two steps or
  more: a name holding a URL of `import.meta.url`'s or `pathToFileURL`'s, or a URL made from such a name, as
  `core/py-check.js`'s `new URL('micropython.wasm', dir).pathname` was (#6773: on Windows `/D:/…`, no file). A page's
  or a request's URL is not one. No such use is left; the test now guards against a new one.
