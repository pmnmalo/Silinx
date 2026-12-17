In detail:

- **The MCP's git_clone never leaves a clone it could not record (#8714):** when the record of the projects the MCP
  server cloned cannot be written (its folder read-only, a full disk), the clone is removed and git_clone fails saying
  why, rather than leaving a project git_push would send anywhere.
