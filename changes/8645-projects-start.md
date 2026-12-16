In detail:

- **`POST /api/projects` takes `start` (#8645, the maintainer's decision):** what the new project begins with,
  `circuit`, `single` or `multi`, as New Project's Start with and the MCP's `start`; `kind`, its older name, is still
  taken, never with `start` (`core/project-start.js` requestKind: one rule and one message for the local server's route
  and the browser edition's store). New Project sends `start`; the MCP's `new_project` takes `start` already and makes
  its project in the server itself, no request sent. docs/PROJECT.md's HTTP API table says so. Tests: project-start,
  project-store (the browser edition's store as the server's), server-api.
