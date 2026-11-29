In short:

- **A System run's errors and warnings in the console once each:** an error no longer goes unsaid, nor a warning said twice.

In detail:

- **A System run's console lines said once each (#6248):** the System Emulator's and Simulate System's views said the
  lines of the run's report past the count said before, but the report rebuilds its lists (the nodes' first), so a new
  line was not always last: an error went unsaid and an old warning was said again. `core/system-said.js` keeps how many
  times each line was said. `test/system-said.test.js`.
