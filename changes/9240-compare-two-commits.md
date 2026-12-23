In short:

- **History…: any two commits compared:** tick two commits to see the files that differ between them, and compare one:
  a drawing by its objects, any other file by its lines.

In detail:

- **A file compared between any two commits (#9240):** in Git ▸ History…, two commits ticked list the files that differ
  between them (changed, new, deleted, renamed), each with Compare, the older commit on the left whichever was ticked
  first; a file renamed between the two is compared with what it was, in a commit's own Compare too. With the system's
  git and, in the browser edition, through GitHub's API. The MCP server's `git` does the same: `diff` with `from` and
  `to`, and with no `path` the files that differ between the two commits.
- **A binary file of a commit (#9240):** opened or compared from History…, it is said not to be a text file, in the
  console; it was shown as garbled text (the system's git) or said not to be in the commit (GitHub's API).
