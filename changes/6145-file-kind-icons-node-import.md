In detail:

- **web/js/file-kind-icons.js imports core/ by a relative path (#6145):** its `/core/file-kinds.js`, the page's path,
  could not be read by Node, so test/tasks.test.js (which imports tasks-flow-files.js) failed on main after #6126; now
  `../../core/file-kinds.js`, as its neighbours, and a unit test of its own.
