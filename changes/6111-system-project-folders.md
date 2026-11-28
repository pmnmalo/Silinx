In detail:

- **A new System project, and a processor board's Board project, gets no src/, sim/ nor constraints/ (#6111):** its
  nodes' sources are each in its own folder (#5488), so the empty folders of an FPGA project were left unused; one list
  of a new project's folders (`core/project-defaults.js` newProjectDirs) for the local server and the browser edition.
