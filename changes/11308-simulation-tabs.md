In short:

- **Simulations of the same name:** two devices' test benches with the same name now open side by side, each in its own tab.
  Before, the second replaced the first.

In detail:

- **A simulation's tab for each device's test bench of a name (#11308):** simulated again, it replaces its own tab alone; its
  row brings its own forward, and each has its own Coverage Report. All of them are back when the project is opened again, in a
  link to the design and for who follows a shared project. A device renamed, its tabs take its new name; taken off the bench,
  they are closed.
- **A renamed device's open views (#11308):** they take its new name as soon as the bench is saved. Before, with the Implementation
  tab not shown, only when a process was run.
