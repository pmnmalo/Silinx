In short:

- *Pull from GitHub* refused because of changes not committed says which files they are.

In detail:

- **A pull, a switch or a merge that would write over files not committed names them (#11357):** the message ended at git's
  "…would be overwritten by merge:". It now has the files, the first five and how many more, in the console and in the
  answer of the MCP's `git`; the hint names the command to give again, and says what to do with new files.
