In detail:

- **One migration of a project of before when it opens, for the local server, the MCP and the browser edition (#7201,
  part of #7189):** its steps (its bench made, a single device's files moved into its folder, a System document or an old
  bench onto the bench, each with its version kept first) moved as they were into `core/project-open.js`, which
  `server/bench-migrate.js` and the browser edition's store call with their own files' reads and writes; nothing
  changed in what they do. Tests: project-open (each step, and every example as a project of before opened by the
  server, the store and the module alone, the same).
