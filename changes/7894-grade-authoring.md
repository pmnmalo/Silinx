In short:

- **A program's test filled from your own program:** Expected from the Reference fills the pin levels a run test expects from
  the program of the project.

In detail:

- **Expected from the Reference for a program (#7894):** in the Exercise document and in the MCP's `grade` (`expected`), a run
  test's pin checks get the levels the project's program gives at their times. Its texts stay as written; one the program
  does not send is a warning.
- **The Classroom's workflow (#7894)** keeps a processor board's compiler and firmware between the pushes, in GitHub's cache,
  so that only the first one downloads them.
