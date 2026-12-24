In detail:

- **A board's own parts at their header's level (#10299):** `boardAutoAssign` puts a bus on them first for a top without the level
  generic too, when they have the header's level; never when a port of the design is named after the resource whose pins they
  share. Tests: ucf, tangnano4k.
