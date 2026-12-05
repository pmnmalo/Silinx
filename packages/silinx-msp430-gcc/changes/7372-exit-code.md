In detail:

- **A failed build leaves `process.exitCode` as it was (#7372):** in Node, Emscripten's runtime set `process.exitCode`
  to a tool's non-zero exit (cc1 on a C error, ld on an overflow), so a process whose build failed on purpose exited 1;
  the driver's `run` keeps it as it was around each tool's run.
