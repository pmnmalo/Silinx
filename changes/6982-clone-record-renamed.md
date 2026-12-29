In detail:

- **A renamed clone of the MCP server's keeps its push limit (#6982):** the record that a project was cloned by the MCP server, which
  limits its `git_push` to `mcp.remotes`, is given to the new name before the folder is renamed. When it cannot be written the rename is
  refused with nothing changed, a rename finished after a stop is taken back, and a record that is there and cannot be read refuses the
  push and is not written over; it is flushed to the disk before it replaces the one before.
