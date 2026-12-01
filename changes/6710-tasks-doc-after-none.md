In short:

- A document opened after the last one was closed (the constraints file, Simulate Bench) comes forward in its task,
  instead of staying hidden behind the task in front.

In detail:

- **A document opened after none (#6710):** once every document was closed, the next one opened was taken for the one
  that came forward in the closed one's place (#854), whose task stays, so a document of another task stayed hidden
  (its tab there, the task in front Design). The last one closed with none in its place is now forgotten
  (`web/js/tasks.js` `followActive`). It made the UI test system-circuit fail on CI when the Design Summary was opened
  and closed before Simulate Bench.
