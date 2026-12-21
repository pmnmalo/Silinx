In short:

- **The versions of a project** keep its pictures and its sources in Latin-1 too, and restore them as they were: a
  restore could destroy one.
- **Merge Contribution** no longer writes a source in Latin-1 over with its accents replaced.

In detail:

- **Versions hold every file (#9292):** a file that is not UTF-8 text (a picture, a firmware, a source in Latin-1) was
  left out of a version without a word; it is now kept as its bytes, restored byte for byte, listed and compared, on the
  local server and in a workspace folder. A file of more than 8 MB, or past 16 MB of such files in a version, is not
  kept: Save Version…, the versions' list and the MCP say so, and a restore neither writes over a file that a version
  does not hold nor removes it. Versions already saved still open and restore; what they left out stays as it is.
- **Sources in Latin-1 in a merge (#9316):** a file that is not UTF-8 text in the project or in the contribution is not
  merged: the project's stays as it is, and Merge Contribution says so. Undo Merge keeps it too.
