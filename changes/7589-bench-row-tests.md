In detail:

- **The UI tests of a new multi-device project's bench (#7589):** since #7547 an empty multi-device project's Design
  pane has one row, the project's, with its bench's [Circuit] badge; system-bench-start and system-bench-instruments
  still waited for a `bench` row as it opened. Both wait for the project's row now.
