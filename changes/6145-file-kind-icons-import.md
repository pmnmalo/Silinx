In detail:

- **`test/tasks.test.js` loads again (#6145):** `web/js/file-kind-icons.js` imports `core/file-kinds.js` by its relative
  path (`../../core/`, as `web/js/api-local.js`), not by the server's (`/core/`), which Node cannot resolve: the unit
  tests that reach it through `web/js/tasks.js` failed before running.
