In detail:

- **A Board project's bench holding its board alone has no row (#6569):** since #6494 a new processor Board project's
  board is on its bench, `bench/bench.circ.json`, alone; the Design pane drew that bench (a Bench row, or a bench node and
  its circuit's module under the board). A bench holding only the Board project's board, no other part and no wire, is
  no assembly yet (Add Bench makes it one, #6539): no row of its own, nor its file or module elsewhere, in the Design
  pane and in project_info's tree (core/project-assembly.js projectAssemblies' `board`, core/project-nodes.js
  systemTree).
