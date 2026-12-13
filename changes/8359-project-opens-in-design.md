In short:

- Opening a project no longer shows the Implement task for an instant before Design.

In detail:

- **A project opens straight in Design (#8359):** while a project opens, its reopened documents (a Design Summary, a
  report, a simulation) no longer bring their tasks forward one by one before Design is set (#1171): each stays its
  task's, Design's last document is in front, and the other task's document comes forward once that task is chosen. At
  start-up the task that was in front comes back with its own document in front (#1337). Rule in
  docs/UI-GUIDELINES.md. Test: the UI test tasks (the task bar recorded on every change while the project opens).
