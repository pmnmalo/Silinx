In detail:

- **A board placed on a System project's bench is its node at once (#6530):** since #6494 a System project's System is
  its bench, and a board or an instrument placed on it from the Circuit editor's Parts panel was its node only once the
  bench was saved: the Design pane had no row for it and the Cable tool none of its interfaces until then. Placing it
  saves the bench, as the System document was written before (web/js/drawings.js). UI tests system-bench-start (#6328)
  and system-bench-instruments (#6433) pass again.
