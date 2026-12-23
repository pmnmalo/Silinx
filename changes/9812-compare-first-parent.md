In short:

- **History…'s Compare:** a commit is compared with the one it was made from, after a merge and in a long history too.

In detail:

- **A commit's own Compare is with its first parent (#9812):** History… compared it with the next commit of its list,
  the other side's after a merge (what that side changed shown reversed), and none for the oldest of the 200 listed (its
  files shown as new). The log now gives each commit's first parent, from git or GitHub's API; the MCP server's `git`
  `log` gives it too (`parent`).
