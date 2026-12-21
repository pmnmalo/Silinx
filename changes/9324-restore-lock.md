In detail:

- **A write made while a version is being restored is no longer lost (#9324):** the restore read the project before it took
  its lock, so a file written meanwhile (by the MCP server, another tab) was in neither the project nor the version kept
  before the restore. It now reads, keeps and writes under the lock; the browser edition reads the project again before
  writing it, and begins again when it changed.
