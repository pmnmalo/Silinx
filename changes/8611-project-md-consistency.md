In detail:

- **docs/PROJECT.md in line with the code (#8611):** the description's format is 7 (#8302: its example and its
  `version` line); a project with no device's drawings have no HDL file, their HDL made in memory (#8219); the bench
  takes register maps and memory files (#8132); a description read without its bench's devices is read as its profile
  or kind says, wherever it is read (`describedShape`), not by the migration alone; the Toolchain Settings are the local
  application's (#8556); the HTTP API table lists every route of the local server, `GET /projects`' fields and
  `GET /devices`' families as they are.
