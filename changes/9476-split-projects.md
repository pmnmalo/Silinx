In detail:

- **`server/projects.js` split (#9476):** making a project (New Project, an example's copy, the MCP server's) and writing its
  board's constraints and generics are in a module of their own, `server/project-create.js`; nothing changes for users.
