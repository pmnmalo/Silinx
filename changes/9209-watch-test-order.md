In detail:

- **Tests: the watcher's two events (#9209):** a source and the project that lists it are written one after the other,
  and a look of the watcher's timer between the two writes tells them apart, the source first.
  `test/project-watch.test.js` compares what the other page was told by path, whichever event told it.
