In detail:

- **A program named without its folder found through PATH alone (#8726):** on Windows git and the jobs' commands are
  resolved to an absolute path through PATH's absolute folders, never the folder they run in (a project's own
  `git.exe`), and `NoDefaultCurrentDirectoryInExePath` is set when the server starts.
