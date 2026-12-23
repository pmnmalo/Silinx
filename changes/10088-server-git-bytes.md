In short:

- **Local server with `SILINX_GIT=github`:** a commit no longer deletes from GitHub a source saved in Latin-1; pictures and
  other binary files are committed too.

In detail:

- **The server's Git through GitHub's API carries a file's bytes (#10088):** a file that was not UTF-8 text was skipped, so
  one GitHub already had counted as deleted and a commit removed it from the branch, and a new one was left out with no
  word. Each file is now compared, committed, cloned and pulled as its bytes, as in the browser edition (#10085). A file
  that cannot be read is named in a warning, in the console and by the MCP's git tools, and its version on GitHub is left
  as it is; a pull then changes nothing.
- **A pull that turns a Latin-1 file into UTF-8 says so**, as saving it does, when a merge brings a character Latin-1 does
  not have; in the browser edition too.
