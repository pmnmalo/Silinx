In detail:

- **Change Mode just after a change (#6446):** going from System back to Board right after the project became a System
  could say "no System document that reads": the plan read the page's file tree, not refreshed yet. It reads the
  project's files from the disk when the dialog opens. And test/project-assembly lists the examples' paths with / on
  Windows too (#6447).
