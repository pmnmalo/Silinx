In detail:

- **The server's jobs never run a shell's inline command (#8802):** `runCommand` (`server/jobs.js`), which runs every
  toolchain and programmer job with no shell, now also refuses a shell given an inline command (`sh -c`, `bash -lc`,
  `cmd /c`, `powershell -Command`): a shell runs a script file, its arguments passed as they are. Its one user, iMPACT's
  wrapper when impact is not on PATH (ISE's `settings64.sh` sourced first), is a script file of the job's temp folder
  instead of `bash -c`. Tests: server-units (an argument with spaces, quotes, `;`, `$( )` reaches the program as one
  word, never run; the inline forms refused), programmer (an ISE folder with those characters), impl.
