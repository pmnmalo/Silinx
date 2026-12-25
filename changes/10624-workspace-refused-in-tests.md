In detail:

- **A test run never uses the user's own workspace (#10624):** a test that sets no workspace of its own is refused, with what
  to set, as it is the user's own configuration (#3420); before, it made its projects in the user's folder. The tests of
  Change Folder…, which read the projects there, have a home of their own.
