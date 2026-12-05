In detail:

- **A failed build leaves `process.exitCode` as it was (#7383):** in Node, Emscripten's runtime set `process.exitCode`
  to a tool's non-zero exit (cc1plus on a sketch's error), so a process whose build failed on purpose exited 1; the
  driver's `run` keeps it as it was around each tool's run.
