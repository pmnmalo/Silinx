In short:

- **Simulate, Emulate and Implement show the Design pane's hierarchy:** the project, its System, its Bench and the boards
  on it, in the same order. A processor board's Board project shows its Bench and its board, with no System row and no
  "shield" row.

In detail:

- **One hierarchy for every view (#6537):** the Simulate, Emulate and Implement panels of a System project and of a
  processor board's Board project draw the Design pane's rows, from one description (`core/project-nodes.js`
  `systemTree`): the project's row, the System's (its own runs under it), each bench where its circuit node is, its boards
  under it, the other nodes in the System's order. A Board project's shield is its Bench, never a node of its own. A
  terminal, or a node with nothing to run in that task, keeps its row, disabled, its tip why. Implement lists the nodes in
  the Design pane's order (its Build Plan still says the build's). A Circuit project's Simulate shows its Design row. The
  MCP's `project_info` gives the same tree (`tree`, and its lines).
