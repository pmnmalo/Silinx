In short:

- **Run Regression is a process:** Stop stops it, and the project cannot be closed or changed for another while it runs.

In detail:

- **Run Regression keeps to its project (#9297):** it read the open project when it ended: another one opened meanwhile had its
  `build/regression.json` overwritten, and a closed one ended it in an error. It is now a process as an implementation:
  one at a time, Open Project and Close Project refused while it runs ("A process is running: stop it (or wait for it to
  finish) first.", which said an implementation before), and Stop ends it after the check (or the mutant of
  an item's mutation check) going on, with nothing kept.
